import { grantFor } from "@/features/members/permissions";
import { beforeEach, describe, expect, test } from "vitest";
import { and, eq } from "drizzle-orm";
import { adminDb } from "@/db/admin";
import {
  auditLog,
  campaigns,
  consents,
  contacts,
  emailMessages,
  heldSiteRequests,
  subscriptions,
} from "@/db/schema";
import { romeMidnightAfter } from "@/features/billing/apply";
import { runBillingDaily } from "@/features/billing/daily";
import { processDueCampaigns } from "@/features/campaigns/send";
import { createContactFor } from "@/features/contacts/service";
import { runQueueOnce } from "@/features/email/queue";
import { memoryTransport } from "@/features/email/transport";
import { buildAccountExportFor } from "@/features/export/service";
import { withSite } from "@/features/site-api/http";
import { createSiteKeyFor } from "@/features/sites/service";
import { createFormFor, submitForm } from "@/features/sites/forms";
import type { ServiceCtx } from "@/lib/service-ctx";
import {
  createTestAccount,
  createTestUser,
  inSendWindow,
  resetDb,
} from "./helpers";

let ctx: ServiceCtx;
const DAY = 86_400_000;

beforeEach(async () => {
  await resetDb();
  const u = await createTestUser();
  ctx = {
    userId: u.userId,
    accountId: (await createTestAccount(u.userId)).accountId,
    role: grantFor("titolare"),
  };
});

const setSub = (s: Partial<typeof subscriptions.$inferInsert>) =>
  adminDb
    .update(subscriptions)
    .set(s)
    .where(eq(subscriptions.accountId, ctx.accountId));
const sub = async () =>
  (
    await adminDb
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.accountId, ctx.accountId))
  )[0];
const systemMails = async () =>
  (
    await adminDb
      .select()
      .from(emailMessages)
      .where(
        and(
          eq(emailMessages.accountId, ctx.accountId),
          eq(emailMessages.kind, "system"),
        ),
      )
  ).map((m) => m.subject);
const readOnly = () => setSub({ status: "read_only" });

describe("billing daily work", () => {
  test("the owner is told 3 days and 1 day before the end of the trial, once each", async () => {
    const now = new Date();
    await setSub({ trialEndsAt: romeMidnightAfter(now, 3) });
    expect((await runBillingDaily(now)).warned).toBe(1);
    await setSub({ trialEndsAt: romeMidnightAfter(now, 2) });
    expect((await runBillingDaily(now)).warned).toBe(0);
    await setSub({ trialEndsAt: romeMidnightAfter(now, 1) });
    expect((await runBillingDaily(now)).warned).toBe(1);
    expect(await systemMails()).toEqual([
      "La prova gratuita finisce tra 3 giorni",
      "La prova gratuita finisce domani",
    ]);
  });

  test("a trial over without a plan becomes read-only, with an email and a line in the register", async () => {
    await setSub({ trialEndsAt: new Date(Date.now() - 1000) });
    expect((await runBillingDaily(new Date())).ended).toBe(1);
    expect((await sub()).status).toBe("read_only");
    expect(await systemMails()).toEqual(["La prova gratuita è finita"]);
    const audit = await adminDb
      .select()
      .from(auditLog)
      .where(eq(auditLog.accountId, ctx.accountId));
    expect(audit.some((a) => a.action === "plan_changed")).toBe(true);
    // Free months given by Simone keep it working.
    await setSub({
      status: "trialing",
      freeUntil: new Date(Date.now() + 30 * DAY),
    });
    expect((await runBillingDaily(new Date())).ended).toBe(0);
  });
});

describe("read-only", () => {
  test("promotional emails do not leave, the system emails to the owner do", async () => {
    const [c] = await adminDb
      .insert(contacts)
      .values({
        accountId: ctx.accountId,
        firstName: "Anna",
        email: "anna@example.com",
      })
      .returning({ id: contacts.id });
    await adminDb
      .insert(consents)
      .values({
        accountId: ctx.accountId,
        contactId: c.id,
        purpose: "email_marketing",
        status: "granted",
        source: "x",
        noticeText: "x",
      });
    const [camp] = await adminDb
      .insert(campaigns)
      .values({
        accountId: ctx.accountId,
        name: "Promo",
        subject: "Ciao",
        status: "sending",
        blocks: [],
      })
      .returning({ id: campaigns.id });
    await adminDb
      .insert(emailMessages)
      .values({
        accountId: ctx.accountId,
        campaignId: camp.id,
        contactId: c.id,
        toEmail: "anna@example.com",
        kind: "campaign",
        subject: "Ciao",
      });
    await adminDb.insert(emailMessages).values({
      accountId: ctx.accountId,
      toEmail: "owner@example.com",
      kind: "system",
      subject: "La prova gratuita è finita",
      body: {
        subject: "La prova gratuita è finita",
        blocks: [{ id: "t", type: "heading", text: "Fine", align: "left" }],
      },
    });
    await readOnly();
    const transport = memoryTransport();
    await runQueueOnce({ transport, now: inSendWindow() });
    expect(transport.sent.map((m) => m.to)).toEqual(["owner@example.com"]);
    const [skipped] = await adminDb
      .select()
      .from(emailMessages)
      .where(eq(emailMessages.kind, "campaign"));
    expect(skipped).toMatchObject({
      status: "skipped",
      skipReason: expect.stringContaining("sola lettura"),
    });
  });

  test("a campaign due while read-only goes back to draft instead of leaving later", async () => {
    const [camp] = await adminDb
      .insert(campaigns)
      .values({
        accountId: ctx.accountId,
        name: "Promo",
        subject: "Ciao",
        status: "scheduled",
        scheduledAt: new Date(Date.now() - 1000),
        blocks: [],
      })
      .returning({ id: campaigns.id });
    await readOnly();
    await processDueCampaigns(new Date());
    const [after] = await adminDb
      .select()
      .from(campaigns)
      .where(eq(campaigns.id, camp.id));
    expect(after).toMatchObject({
      status: "draft",
      scheduledAt: null,
      sendError: expect.stringContaining("sola lettura"),
    });
  });

  test("connected sites read but do not write, public forms put messages aside", async () => {
    const k = await createSiteKeyFor(ctx, "Sito");
    if (!k.ok) throw new Error(k.error);
    const f = await createFormFor(ctx, {
      name: "Contatti",
      items: [
        { key: "name", label: "Nome e cognome", required: false },
        { key: "email", label: "Email", required: false },
      ],
      privacyUrl: "https://pizzeria.example/privacy",
    } as Parameters<typeof createFormFor>[1]);
    if (!f.ok) throw new Error(f.error);
    await readOnly();
    const req = (method: string) =>
      new Request("http://localhost/api/v1/contacts", {
        method,
        headers: {
          authorization: `Bearer ${k.data.key}`,
          "content-type": "application/json",
        },
        ...(method === "POST" && {
          body: JSON.stringify({ email: "x@example.com" }),
        }),
      });
    const post = await withSite(req("POST"), async () => ({
      ok: true as const,
      data: "written",
    }));
    expect(post.status).toBe(403);
    expect(await post.json()).toMatchObject({ code: "account_read_only" });
    const get = await withSite(req("GET"), async () => ({
      ok: true as const,
      data: "read",
    }));
    expect(get.status).toBe(200);
    // The visitor is thanked; the message waits for the owner and no person is created.
    expect(
      await submitForm(f.data.id, { name: "Anna", email: "anna@example.com" }),
    ).toMatchObject({ ok: true });
    expect(
      await adminDb
        .select()
        .from(heldSiteRequests)
        .where(eq(heldSiteRequests.accountId, ctx.accountId)),
    ).toMatchObject([{ kind: "form", reason: "read_only" }]);
    expect(
      await adminDb
        .select()
        .from(contacts)
        .where(eq(contacts.accountId, ctx.accountId)),
    ).toHaveLength(0);
  });

  test("the full export still works", async () => {
    await createContactFor(ctx, { firstName: "Anna" });
    await readOnly();
    const r = await buildAccountExportFor({
      ...ctx,
      role: { ...ctx.role, readOnly: true },
    });
    expect(r.ok).toBe(true);
  });
});
