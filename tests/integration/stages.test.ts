import { beforeEach, describe, expect, test } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { adminDb } from "@/db/admin";
import { withMailDb, withUserDb } from "@/db/client";
import {
  accounts,
  automationSignals,
  automations,
  companies,
  contacts,
  timelineEvents,
} from "@/db/schema";
import {
  createContactFor,
  updateContactFor,
} from "@/features/contacts/service";
import { grantFor } from "@/features/members/permissions";
import { createOrderFor } from "@/features/orders/service";
import { createDealFor } from "@/features/sales/deals";
import { filterWhere } from "@/features/segments/service";
import { createListFor } from "@/features/mailing-lists/service";
import { createFormFor, submitForm } from "@/features/sites/forms";
import { saveStageRulesFor, stageOverviewFor } from "@/features/stages/service";
import type { ServiceCtx } from "@/lib/service-ctx";
import {
  createTestAccount,
  createTestUser,
  memberWithRole,
  resetDb,
  testVat,
} from "./helpers";
import { createCompanyFor } from "@/features/companies/service";

// Plan tappa 10, Task 3: lead stages, the history of every change and the automatic moves (only forward).

let ctx: ServiceCtx;
const allOn = {
  loyalty: false,
  orders: true,
  sales: true,
  campaigns: true,
  events: false,
};

beforeEach(async () => {
  await resetDb();
  const u = await createTestUser();
  ctx = {
    userId: u.userId,
    accountId: (await createTestAccount(u.userId)).accountId,
    role: grantFor("titolare"),
  };
  await adminDb
    .update(accounts)
    .set({ modules: allOn })
    .where(eq(accounts.id, ctx.accountId));
});

const person = async (firstName: string) => {
  const r = await createContactFor(ctx, { firstName });
  if (!r.ok) throw new Error(r.error);
  return r.data.id;
};
const stageOf = async (id: string) =>
  (
    await adminDb
      .select({ s: contacts.stage })
      .from(contacts)
      .where(eq(contacts.id, id))
  )[0].s;
const history = (id: string) =>
  adminDb
    .select({ data: timelineEvents.data, actor: timelineEvents.actorUserId })
    .from(timelineEvents)
    .where(
      and(eq(timelineEvents.entityId, id), eq(timelineEvents.kind, "stage")),
    )
    .orderBy(timelineEvents.occurredAt);
const order = (contactId: string) =>
  createOrderFor(ctx, { contactId, channel: "banco", totalCents: 1000 });

describe("a mano", () => {
  test("una persona nuova è Lead; il cambio a mano va nella cronologia con chi l’ha fatto", async () => {
    const id = await person("Anna");
    expect(await stageOf(id)).toBe("lead");
    expect(await history(id)).toEqual([]);
    expect(
      (await updateContactFor(ctx, id, { firstName: "Anna", stage: "sql" })).ok,
    ).toBe(true);
    expect(await stageOf(id)).toBe("sql");
    expect(await history(id)).toEqual([
      {
        data: { from: "lead", to: "sql", reason: "manual" },
        actor: ctx.userId,
      },
    ]);
    // Salvare senza cambiare la fase non scrive niente.
    await updateContactFor(ctx, id, { firstName: "Anna B", stage: "sql" });
    expect(await history(id)).toHaveLength(1);
  });

  test("una fase che non esiste è rifiutata", async () => {
    const id = await person("Anna");
    expect(
      await updateContactFor(ctx, id, {
        firstName: "Anna",
        stage: "vip" as "lead",
      }),
    ).toMatchObject({ ok: false });
  });
});

describe("passaggi automatici", () => {
  test("primo ordine → Cliente, terzo → Cliente fedele, con il motivo", async () => {
    const id = await person("Bruno");
    await order(id);
    expect(await stageOf(id)).toBe("customer");
    await order(id);
    expect(await stageOf(id)).toBe("customer");
    await order(id);
    expect(await stageOf(id)).toBe("loyal");
    expect((await history(id)).map((h) => [h.data, h.actor])).toEqual([
      [{ from: "lead", to: "customer", reason: "order" }, null],
      [{ from: "customer", to: "loyal", reason: "loyal" }, null],
    ]);
  });

  test("solo in avanti, e chi è in Altro non si sposta", async () => {
    const ahead = await person("Carla");
    await updateContactFor(ctx, ahead, { firstName: "Carla", stage: "loyal" });
    await order(ahead);
    expect(await stageOf(ahead)).toBe("loyal");
    const other = await person("Fornitore");
    await updateContactFor(ctx, other, {
      firstName: "Fornitore",
      stage: "other",
    });
    await order(other);
    expect(await stageOf(other)).toBe("other");
  });

  test("trattativa aperta → Opportunità, anche per l’azienda", async () => {
    const id = await person("Dario");
    const co = await createCompanyFor(ctx, {
      name: "Rossi srl",
      vatNumber: testVat(1),
    });
    if (!co.ok) throw new Error(co.error);
    expect(
      (
        await createDealFor(ctx, {
          title: "Cucina",
          valueCents: 0,
          contactId: id,
          companyId: co.data.id,
        })
      ).ok,
    ).toBe(true);
    expect(await stageOf(id)).toBe("opportunity");
    expect(
      (
        await adminDb
          .select({ s: companies.stage })
          .from(companies)
          .where(eq(companies.id, co.data.id))
      )[0].s,
    ).toBe("opportunity");
  });

  test("una regola spenta non sposta nessuno; si riaccende", async () => {
    expect(
      (
        await saveStageRulesFor(ctx, {
          form: true,
          deal: true,
          order: false,
          loyal: true,
        })
      ).ok,
    ).toBe(true);
    const id = await person("Elena");
    await order(id);
    expect(await stageOf(id)).toBe("lead");
    await saveStageRulesFor(ctx, {
      form: true,
      deal: true,
      order: true,
      loyal: true,
    });
    await order(id);
    expect(await stageOf(id)).toBe("customer");
  });

  test("modulo del sito → Lead; iscrizione alla newsletter → Iscritto", async () => {
    const plain = await createFormFor(ctx, {
      name: "Contatti",
      items: [
        { key: "name", label: "Nome e cognome", required: false },
        { key: "email", label: "Email", required: false },
      ],
      privacyUrl: "https://pizzeria.example/privacy",
      requireConsentEmail: false,
      successMessage: "Grazie",
    });
    const list = await createListFor(ctx, { name: "Newsletter" });
    if (!plain.ok || !list.ok) throw new Error("setup");
    const news = await createFormFor(ctx, {
      name: "Newsletter",
      items: [{ key: "email", label: "Email", required: false }],
      privacyUrl: "https://pizzeria.example/privacy",
      listId: list.data.id,
      consentText: "Voglio la newsletter",
      requireConsentEmail: true,
      successMessage: "Grazie",
    });
    if (!news.ok) throw new Error(news.error);
    await submitForm(news.data.id, {
      email: "iscritta@example.com",
      consentEmail: true,
    });
    const [sub] = await adminDb
      .select()
      .from(contacts)
      .where(eq(contacts.email, "iscritta@example.com"));
    expect(sub.stage).toBe("subscriber");
    await submitForm(plain.data.id, {
      name: "Iscritta",
      email: "iscritta@example.com",
    });
    expect(await stageOf(sub.id)).toBe("lead");
    expect((await history(sub.id)).map((h) => h.data)).toEqual([
      { from: "subscriber", to: "lead", reason: "form" },
    ]);
  });
});

describe("permessi e separazione", () => {
  test("solo chi cambia le impostazioni accende o spegne le regole", async () => {
    const s = (await createTestUser()).userId;
    await memberWithRole(ctx.accountId, s, "collaboratore");
    const staff: ServiceCtx = {
      userId: s,
      accountId: ctx.accountId,
      role: grantFor("collaboratore"),
    };
    expect(
      await saveStageRulesFor(staff, {
        form: false,
        deal: false,
        order: false,
        loyal: false,
      }),
    ).toMatchObject({ ok: false, code: "forbidden" });
  });

  test("un utente non può chiamare da solo le funzioni che spostano le fasi", async () => {
    const id = await person("Fabio");
    await expect(
      withUserDb(ctx.userId, (tx) =>
        tx.execute(
          sql`select public.advance_stage(${ctx.accountId}::uuid, 'contacts', ${id}::uuid, 'loyal', 'order')`,
        ),
      ),
    ).rejects.toThrow();
    await expect(
      withUserDb(ctx.userId, (tx) =>
        tx.execute(
          sql`select public.stage_from_automation(${ctx.accountId}::uuid, ${id}::uuid, 'loyal')`,
        ),
      ),
    ).rejects.toThrow();
  });

  test("il passo delle automazioni cambia solo le persone del suo account", async () => {
    const id = await person("Gina");
    const other = await createTestUser();
    const otherAccount = (await createTestAccount(other.userId)).accountId;
    await expect(
      withMailDb(otherAccount, (tx) =>
        tx.execute(
          sql`select public.stage_from_automation(${ctx.accountId}::uuid, ${id}::uuid, 'sql')`,
        ),
      ),
    ).rejects.toThrow();
    const [r] = (await withMailDb(ctx.accountId, (tx) =>
      tx.execute(
        sql`select public.stage_from_automation(${ctx.accountId}::uuid, ${id}::uuid, 'sql') as changed`,
      ),
    )) as unknown as { changed: boolean }[];
    expect(r.changed).toBe(true);
    expect(await stageOf(id)).toBe("sql");
    expect((await history(id)).map((h) => h.data)).toEqual([
      { from: "lead", to: "sql", reason: "automation" },
    ]);
  });

  test("un’automazione accesa che parte dal cambio di fase riceve il segnale", async () => {
    const id = await person("Ivo");
    await adminDb.insert(automations).values({
      accountId: ctx.accountId,
      name: "SQL",
      kind: "trigger",
      status: "active",
      trigger: { type: "stage_changed", stage: "sql" },
      steps: [],
      createdBy: ctx.userId,
    } as typeof automations.$inferInsert);
    await updateContactFor(ctx, id, { firstName: "Ivo", stage: "sql" });
    const signals = await adminDb
      .select()
      .from(automationSignals)
      .where(eq(automationSignals.contactId, id));
    expect(signals.map((s) => [s.kind, s.data])).toEqual([
      ["stage_changed", { from: "lead", to: "sql" }],
    ]);
  });
});

test("filtri e conteggi per fase", async () => {
  const a = await person("Luca");
  await person("Marta");
  await updateContactFor(ctx, a, { firstName: "Luca", stage: "mql" });
  const where = await withUserDb(ctx.userId, (tx) =>
    filterWhere(tx, ctx.accountId, "contact", {
      match: "all",
      conditions: [{ field: "stage", op: "eq", value: "mql" }],
    }),
  );
  const rows = await withUserDb(ctx.userId, (tx) =>
    tx.select({ id: contacts.id }).from(contacts).where(where),
  );
  expect(rows.map((r) => r.id)).toEqual([a]);
  const o = await stageOverviewFor(ctx);
  expect(o.counts.mql.contacts).toBe(1);
  expect(o.counts.lead.contacts).toBe(1);
});
