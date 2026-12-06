import { beforeEach, describe, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { adminDb } from "@/db/admin";
import { withMailDb, withUserDb } from "@/db/client";
import {
  automations,
  automationSignals,
  campaigns,
  emailMessages,
  listSubscriptions,
  mailingLists,
} from "@/db/schema";
import { createContactFor } from "@/features/contacts/service";
import { adjustPointsFor, enrollTx } from "@/features/loyalty/service";
import { grantFor } from "@/features/members/permissions";
import {
  completeOrderWithPointsTx,
  placeOrderTx,
} from "@/features/orders/with-loyalty";
import { createFormFor, submitForm } from "@/features/sites/forms";
import { addTagToManyFor, createTagFor } from "@/features/tags/service";
import { purgeSignals, takeSignals } from "@/features/automations/signals";
import type { ServiceCtx } from "@/lib/service-ctx";
import { createTestAccount, createTestUser, resetDb } from "./helpers";

let a: ServiceCtx;
let b: ServiceCtx;
let anna: string;

async function activeAutomation(
  accountId: string,
  trigger: Record<string, unknown>,
) {
  await adminDb.insert(automations).values({
    accountId,
    name: "Prova",
    kind: "trigger",
    status: "active",
    trigger,
  });
}
const signals = () =>
  adminDb.select().from(automationSignals).orderBy(automationSignals.id);

beforeEach(async () => {
  await resetDb();
  const ua = await createTestUser();
  const ub = await createTestUser();
  a = {
    userId: ua.userId,
    accountId: (await createTestAccount(ua.userId)).accountId,
    role: grantFor("titolare"),
  };
  b = {
    userId: ub.userId,
    accountId: (await createTestAccount(ub.userId)).accountId,
    role: grantFor("titolare"),
  };
  const c = await createContactFor(a, {
    firstName: "Anna",
    email: "anna@example.com",
  });
  if (!c.ok) throw new Error("setup");
  anna = c.data.id;
});

describe("a signal from every path", () => {
  test("tag added by a bulk operation", async () => {
    await activeAutomation(a.accountId, {
      type: "tag_added",
      tagId: "00000000-0000-4000-8000-000000000001",
    });
    const t = await createTagFor(a, { name: "VIP", color: "red" });
    if (!t.ok) throw new Error("tag");
    await addTagToManyFor(a, "contact", [anna], t.data.id);
    expect(await signals()).toMatchObject([
      {
        accountId: a.accountId,
        kind: "tag_added",
        contactId: anna,
        data: { tagId: t.data.id },
      },
    ]);
  });

  test("list joined, also when a pending subscription is confirmed by the worker", async () => {
    await activeAutomation(a.accountId, {
      type: "audience",
      lists: [],
      segments: [],
    });
    const [list] = await adminDb
      .insert(mailingLists)
      .values({ accountId: a.accountId, name: "News" })
      .returning();
    await withUserDb(a.userId, (tx) =>
      tx.insert(listSubscriptions).values({
        accountId: a.accountId,
        listId: list.id,
        contactId: anna,
        status: "pending",
        source: "manual",
      }),
    );
    expect(await signals()).toEqual([]);
    await withMailDb(a.accountId, (tx) =>
      tx
        .update(listSubscriptions)
        .set({ status: "subscribed" })
        .where(eq(listSubscriptions.listId, list.id)),
    );
    expect(await signals()).toMatchObject([
      { kind: "list_joined", contactId: anna, data: { listId: list.id } },
    ]);
  });

  test("orders: completed, and the first one only once", async () => {
    await activeAutomation(a.accountId, { type: "first_order" });
    await activeAutomation(a.accountId, { type: "order_completed" });
    const place = async () => {
      const r = await withUserDb(a.userId, (tx) =>
        placeOrderTx(tx, a, {
          contactId: anna,
          channel: "banco",
          totalCents: 1000,
          status: "pending",
        }),
      );
      if (!r.ok) throw new Error(r.error);
      return r.data.id;
    };
    const first = await place();
    await withUserDb(a.userId, (tx) => completeOrderWithPointsTx(tx, a, first));
    await withUserDb(a.userId, (tx) => completeOrderWithPointsTx(tx, a, first));
    const second = await place();
    await withUserDb(a.userId, (tx) =>
      completeOrderWithPointsTx(tx, a, second),
    );
    expect((await signals()).map((s) => s.kind)).toEqual([
      "order_completed",
      "first_order",
      "order_completed",
    ]);
  });

  test("points given at the desk", async () => {
    await activeAutomation(a.accountId, {
      type: "reward_unlocked",
      rewardId: null,
    });
    await withUserDb(a.userId, (tx) => enrollTx(tx, a, anna, "cassa"));
    await adjustPointsFor(a, anna, 50, "Regalo");
    expect(await signals()).toMatchObject([
      {
        kind: "points_changed",
        contactId: anna,
        data: { delta: 50, kind: "adjust" },
      },
    ]);
  });

  test("a form of the site (crm_site)", async () => {
    await activeAutomation(a.accountId, {
      type: "form_submitted",
      formId: null,
    });
    const f = await createFormFor(a, {
      name: "Contatti",
      items: [
        { key: "name", label: "Nome e cognome", required: false },
        { key: "email", label: "Email", required: false },
      ],
      privacyUrl: "https://pizzeria.example/privacy",
      consentText: "Ok",
      requireConsentEmail: false,
      successMessage: "Grazie",
    });
    if (!f.ok) throw new Error(f.error);
    await submitForm(f.data.id, { name: "Bea", email: "bea@example.com" });
    expect(await signals()).toMatchObject([
      { kind: "form_submitted", data: { formId: f.data.id } },
    ]);
  });

  test("the first click on a campaign, not the second", async () => {
    await activeAutomation(a.accountId, {
      type: "clicked_campaign",
      campaignId: null,
    });
    const [c] = await adminDb
      .insert(campaigns)
      .values({
        accountId: a.accountId,
        name: "Promo",
        subject: "x",
        blocks: [],
      })
      .returning();
    const [m] = await adminDb
      .insert(emailMessages)
      .values({
        accountId: a.accountId,
        campaignId: c.id,
        contactId: anna,
        toEmail: "anna@example.com",
        kind: "campaign",
        subject: "x",
        status: "sent",
      })
      .returning();
    await withMailDb(a.accountId, (tx) =>
      tx
        .update(emailMessages)
        .set({ firstClickAt: new Date(), clicks: 1 })
        .where(eq(emailMessages.id, m.id)),
    );
    await withMailDb(a.accountId, (tx) =>
      tx
        .update(emailMessages)
        .set({ lastClickAt: new Date(), clicks: 2 })
        .where(eq(emailMessages.id, m.id)),
    );
    expect(await signals()).toMatchObject([
      { kind: "clicked_campaign", data: { campaignId: c.id } },
    ]);
  });
});

describe("only when needed, only once", () => {
  test("no active automation with that start: no signal (paused ones do not count)", async () => {
    await adminDb.insert(automations).values({
      accountId: a.accountId,
      name: "Ferma",
      kind: "trigger",
      status: "paused",
      trigger: { type: "order_completed" },
    });
    await activeAutomation(b.accountId, {
      type: "tag_added",
      tagId: "00000000-0000-4000-8000-000000000001",
    });
    const t = await createTagFor(a, { name: "VIP", color: "red" });
    if (!t.ok) throw new Error("tag");
    await addTagToManyFor(a, "contact", [anna], t.data.id);
    expect(await signals()).toEqual([]);
  });

  test("two workers never take the same signal; processed ones are purged after a week", async () => {
    await activeAutomation(a.accountId, { type: "points_reached", points: 10 });
    await withUserDb(a.userId, (tx) => enrollTx(tx, a, anna, "cassa"));
    for (let i = 0; i < 6; i++) await adjustPointsFor(a, anna, 5, "x");
    const [x, y] = await Promise.all([takeSignals(4), takeSignals(4)]);
    const ids = [...x, ...y].map((s) => s.id);
    expect(ids.length).toBe(6);
    expect(new Set(ids).size).toBe(6);
    expect(await takeSignals()).toEqual([]);
    expect(await purgeSignals(new Date(Date.now() + 8 * 86_400_000))).toBe(6);
  });
});
