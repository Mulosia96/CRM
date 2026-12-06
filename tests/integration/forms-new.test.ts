import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { and, eq } from "drizzle-orm";
import { adminDb } from "@/db/admin";
import {
  accounts,
  automationEnrollments,
  automations,
  contacts,
  customFieldDefs,
  deals,
  emailMessages,
  eventPeople,
  events,
  forms,
  notifications,
  salesPipelines,
  salesStages,
  tasks,
  timelineEvents,
} from "@/db/schema";
import { grantFor } from "@/features/members/permissions";
import { setMxLookup } from "@/features/sites/form-spam";
import {
  createFormFor,
  publicForm,
  submitForm,
  updateFormFor,
  type FormInput,
} from "@/features/sites/forms";
import type { ServiceCtx } from "@/lib/service-ctx";
import { createTestAccount, createTestUser, resetDb } from "./helpers";

// Tappa 13, Tasks 1, 2 and 6: forms with the chosen fields (also custom ones), what happens after a submission and
// the anti-spam checks. The old flat body of the pasted script keeps working (forms.test.ts).

let owner: ServiceCtx;
let accountId: string;
const privacyUrl = "https://pizzeria.example/privacy";
const slow = { t: 5000 };

const form = (extra: Partial<FormInput> = {}): FormInput => ({
  name: "Richiesta preventivo",
  items: [
    { key: "first_name", label: "Nome", required: true },
    { key: "last_name", label: "Cognome", required: false },
    { key: "email", label: "Email", required: true },
    { key: "company", label: "Azienda", required: false },
    { key: "city", label: "Città", required: false },
    { key: "province", label: "Provincia", required: false },
    { key: "birth_date", label: "Data di nascita", required: false },
    { key: "custom:taglia", label: "Taglia", required: false },
    { key: "custom:allergie", label: "Allergie", required: false },
  ],
  privacyUrl,
  ...extra,
});

async function made(input: FormInput) {
  const r = await createFormFor(owner, input);
  if (!r.ok) throw new Error(r.error);
  return r.data.id;
}
const person = async (email: string) =>
  (
    await adminDb
      .select()
      .from(contacts)
      .where(and(eq(contacts.accountId, accountId), eq(contacts.email, email)))
  )[0];

beforeEach(async () => {
  await resetDb();
  const u = await createTestUser();
  accountId = (await createTestAccount(u.userId, "Pizzeria Da Lucia"))
    .accountId;
  owner = { userId: u.userId, accountId, role: grantFor("titolare") };
  await adminDb.insert(customFieldDefs).values([
    {
      accountId,
      objectType: "contact",
      key: "taglia",
      label: "Taglia",
      type: "select",
      options: ["S", "M", "L"],
    },
    {
      accountId,
      objectType: "contact",
      key: "allergie",
      label: "Allergie",
      type: "boolean",
    },
  ]);
});
afterEach(() => setMxLookup(null));

describe("the chosen fields", () => {
  test("CRM and custom fields fill the person; the company and the custom answers are in the timeline", async () => {
    const id = await made(form());
    const pub = await publicForm(id);
    expect(pub?.fields.find((f) => f.key === "custom:taglia")).toMatchObject({
      input: "select",
      options: ["S", "M", "L"],
    });
    const r = await submitForm(id, {
      ...slow,
      values: {
        first_name: "Anna",
        last_name: "Rossi",
        email: "Anna@Example.com",
        company: "Rossi srl",
        city: "Cagliari",
        province: "Cagliari",
        birth_date: "1990-05-04",
        "custom:taglia": "M",
        "custom:allergie": true,
      },
    });
    expect(r).toMatchObject({ ok: true });
    const anna = await person("anna@example.com");
    expect(anna).toMatchObject({
      firstName: "Anna",
      lastName: "Rossi",
      source: "form",
      birthDate: "1990-05-04",
    });
    expect(anna.address).toMatchObject({ city: "Cagliari", province: "CA" });
    expect(anna.custom).toEqual({ taglia: "M", allergie: true });
    const [ev] = await adminDb
      .select()
      .from(timelineEvents)
      .where(
        and(
          eq(timelineEvents.entityId, anna.id),
          eq(timelineEvents.kind, "form"),
        ),
      );
    expect(ev.data).toMatchObject({
      formName: "Richiesta preventivo",
      answers: expect.arrayContaining([
        { label: "Azienda", value: "Rossi srl" },
      ]),
    });
  });

  test("a person already there is updated without losing what is there", async () => {
    const [c] = await adminDb
      .insert(contacts)
      .values({
        accountId,
        firstName: "Anna",
        email: "anna@example.com",
        address: { city: "Sassari" },
        custom: { taglia: "S" },
      })
      .returning();
    const id = await made(form());
    await submitForm(id, {
      ...slow,
      values: {
        first_name: "Annina",
        email: "anna@example.com",
        city: "Cagliari",
        "custom:taglia": "L",
        last_name: "Rossi",
      },
    });
    const anna = await person("anna@example.com");
    expect(anna.id).toBe(c.id);
    expect(anna).toMatchObject({ firstName: "Anna", lastName: "Rossi" });
    expect(anna.address).toMatchObject({ city: "Sassari" });
    expect(anna.custom).toMatchObject({ taglia: "S" });
  });

  test("required fields, wrong answers and choices are refused with a clear message", async () => {
    const id = await made(form());
    expect(
      await submitForm(id, { ...slow, values: { email: "anna@example.com" } }),
    ).toEqual({ ok: false, error: "Compila il campo “Nome”", code: "invalid" });
    expect(
      await submitForm(id, {
        ...slow,
        values: {
          first_name: "A",
          email: "anna@example.com",
          "custom:taglia": "XXL",
        },
      }),
    ).toMatchObject({
      ok: false,
      error: "Scegli una delle risposte di “Taglia”",
    });
    expect(
      await submitForm(id, {
        ...slow,
        values: {
          first_name: "A",
          email: "anna@example.com",
          birth_date: "2999-01-01",
        },
      }),
    ).toMatchObject({ ok: false });
    expect(
      await adminDb
        .select()
        .from(contacts)
        .where(eq(contacts.accountId, accountId)),
    ).toHaveLength(0);
  });

  test("the form is checked: privacy link, at most 20 fields, email or phone, custom fields that exist", async () => {
    expect(
      await createFormFor(owner, form({ privacyUrl: null })),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining("informativa privacy"),
    });
    const many = Array.from({ length: 21 }, (_, i) => ({
      key: `custom:c${i}`,
      label: `C${i}`,
      required: false,
    }));
    expect(await createFormFor(owner, form({ items: many }))).toMatchObject({
      ok: false,
      code: "invalid",
    });
    expect(
      await createFormFor(
        owner,
        form({ items: [{ key: "name", label: "Nome", required: false }] }),
      ),
    ).toMatchObject({ ok: false });
    expect(
      await createFormFor(
        owner,
        form({
          items: [
            { key: "email", label: "Email", required: true },
            { key: "custom:nope", label: "X", required: false },
          ],
        }),
      ),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining("non esiste"),
    });
    // A list needs the consent text (double opt-in).
    expect(
      await createFormFor({ ...owner, role: grantFor("sola_lettura") }, form()),
    ).toMatchObject({ ok: false, code: "forbidden" });
  });
});

describe("what happens after a submission", () => {
  test("stage only forward, a task for a colleague with a notification, the thank-you email (not promotional)", async () => {
    const id = await made(
      form({
        actions: {
          stage: "sql",
          task: {
            title: "Richiamare {{nome}}",
            assignedUserId: owner.userId,
            inDays: 2,
          },
          thankYou: {
            subject: "Grazie!",
            blocks: [
              {
                id: "t",
                type: "text",
                html: "<p>Ciao</p><script>x</script>",
                align: "left",
              },
            ],
          },
          redirectUrl: "https://pizzeria.example/grazie",
        },
      }),
    );
    const r = await submitForm(id, {
      ...slow,
      values: { first_name: "Anna", email: "anna@example.com" },
    });
    expect(r).toMatchObject({
      ok: true,
      data: { redirectUrl: "https://pizzeria.example/grazie" },
    });
    const anna = await person("anna@example.com");
    expect(anna.stage).toBe("sql");
    const [t] = await adminDb
      .select()
      .from(tasks)
      .where(eq(tasks.contactId, anna.id));
    expect(t).toMatchObject({
      title: "Richiamare Anna",
      assignedUserId: owner.userId,
    });
    expect(
      await adminDb
        .select()
        .from(notifications)
        .where(eq(notifications.userId, owner.userId)),
    ).toHaveLength(1);
    const [m] = await adminDb
      .select()
      .from(emailMessages)
      .where(eq(emailMessages.contactId, anna.id));
    expect(m).toMatchObject({
      kind: "form",
      toEmail: "anna@example.com",
      subject: "Grazie!",
    });
    expect(JSON.stringify(m.body)).not.toContain("script");

    // A customer stays a customer.
    await adminDb
      .update(contacts)
      .set({ stage: "customer" })
      .where(eq(contacts.id, anna.id));
    await submitForm(id, {
      ...slow,
      values: { first_name: "Anna", email: "anna@example.com" },
    });
    expect((await person("anna@example.com")).stage).toBe("customer");
  });

  test("the person registers to an event of the CRM; a quote request opens a deal when sales are on", async () => {
    const [ev] = await adminDb
      .insert(events)
      .values({
        accountId,
        name: "Serata",
        type: "live",
        startsOn: "2027-01-10",
        endsOn: "2027-01-10",
      })
      .returning();
    await adminDb
      .update(accounts)
      .set({
        modules: {
          sales: true,
          campaigns: true,
          events: true,
          orders: false,
          loyalty: false,
        },
      })
      .where(eq(accounts.id, accountId));
    // The first open stage of the first pipeline (every account gets one).
    const [st] = await adminDb
      .select({ id: salesStages.id, pipelineId: salesStages.pipelineId })
      .from(salesStages)
      .innerJoin(salesPipelines, eq(salesPipelines.id, salesStages.pipelineId))
      .where(
        and(eq(salesStages.accountId, accountId), eq(salesStages.kind, "open")),
      )
      .orderBy(salesPipelines.position, salesStages.position)
      .limit(1);
    const id = await made(
      form({ actions: { eventId: ev.id, createDeal: true } }),
    );
    await submitForm(id, {
      ...slow,
      values: {
        first_name: "Anna",
        last_name: "Rossi",
        email: "anna@example.com",
      },
    });
    const anna = await person("anna@example.com");
    expect(
      await adminDb
        .select()
        .from(eventPeople)
        .where(eq(eventPeople.contactId, anna.id)),
    ).toMatchObject([{ eventId: ev.id, status: "registered" }]);
    expect(
      await adminDb.select().from(deals).where(eq(deals.contactId, anna.id)),
    ).toMatchObject([
      {
        title: "Richiesta preventivo: Anna Rossi",
        stageId: st.id,
        pipelineId: st.pipelineId,
      },
    ]);
  });

  test("only an automation that starts by hand can be chosen; the person enters it", async () => {
    const [manual] = await adminDb
      .insert(automations)
      .values({
        accountId,
        name: "Benvenuto",
        kind: "trigger",
        status: "active",
        trigger: { type: "manual" },
        steps: [{ id: "e", type: "end" }],
        activatedAt: new Date(),
      })
      .returning();
    const [other] = await adminDb
      .insert(automations)
      .values({
        accountId,
        name: "Tag",
        kind: "trigger",
        status: "active",
        trigger: { type: "form_submitted", formId: null },
        steps: [{ id: "e", type: "end" }],
      })
      .returning();
    expect(
      await createFormFor(owner, form({ actions: { automationId: other.id } })),
    ).toMatchObject({ ok: false, code: "invalid" });
    const id = await made(form({ actions: { automationId: manual.id } }));
    await submitForm(id, {
      ...slow,
      values: { first_name: "Anna", email: "anna@example.com" },
    });
    const anna = await person("anna@example.com");
    expect(
      await adminDb
        .select()
        .from(automationEnrollments)
        .where(eq(automationEnrollments.contactId, anna.id)),
    ).toMatchObject([{ automationId: manual.id }]);
  });

  test("things of another account cannot be chosen", async () => {
    const u = await createTestUser();
    const other = (await createTestAccount(u.userId)).accountId;
    const [ev] = await adminDb
      .insert(events)
      .values({
        accountId: other,
        name: "Altro",
        type: "live",
        startsOn: "2027-01-10",
        endsOn: "2027-01-10",
      })
      .returning();
    expect(
      await createFormFor(owner, form({ actions: { eventId: ev.id } })),
    ).toMatchObject({ ok: false, code: "not_found" });
    expect(
      await createFormFor(
        owner,
        form({
          actions: {
            task: { title: "X", assignedUserId: u.userId, inDays: 1 },
          },
        }),
      ),
    ).toMatchObject({ ok: false });
  });
});

describe("anti-spam", () => {
  test("too fast, or the hidden field filled: answered ok, nobody created, the form counts it", async () => {
    const id = await made(form());
    expect(
      await submitForm(id, {
        t: 500,
        values: { first_name: "Bot", email: "bot@example.com" },
      }),
    ).toMatchObject({ ok: true });
    expect(
      await submitForm(id, {
        ...slow,
        website: "x",
        values: { first_name: "Bot", email: "bot@example.com" },
      }),
    ).toMatchObject({ ok: true });
    expect(
      await adminDb
        .select()
        .from(contacts)
        .where(eq(contacts.accountId, accountId)),
    ).toHaveLength(0);
    const [f] = await adminDb
      .select({ n: forms.spamBlocked })
      .from(forms)
      .where(eq(forms.id, id));
    expect(f.n).toBe(2);
  });

  test("an email whose domain does not receive mail is refused (the visitor is told), the others pass", async () => {
    delete process.env.FORMS_EMAIL_CHECK;
    try {
      setMxLookup(async (domain) =>
        domain === "nonesiste.example" ? "no" : "yes",
      );
      const id = await made(form());
      expect(
        await submitForm(id, {
          ...slow,
          values: { first_name: "A", email: "a@nonesiste.example" },
        }),
      ).toMatchObject({ ok: false, code: "invalid" });
      expect(
        await submitForm(id, {
          ...slow,
          values: { first_name: "A", email: "a@pizzeria.example" },
        }),
      ).toMatchObject({ ok: true });
    } finally {
      process.env.FORMS_EMAIL_CHECK = "off";
    }
  });

  test("Turnstile stays off without its keys", async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    const id = await made(form());
    expect(
      await submitForm(id, {
        ...slow,
        values: { first_name: "A", email: "a@example.com" },
      }),
    ).toMatchObject({ ok: true });
  });

  test("saving the form keeps the counter of the stopped submissions", async () => {
    const id = await made(form());
    await submitForm(id, { t: 10, values: { email: "x@example.com" } });
    await updateFormFor(owner, id, form({ name: "Nuovo nome" }));
    expect(
      (
        await adminDb
          .select({ n: forms.spamBlocked })
          .from(forms)
          .where(eq(forms.id, id))
      )[0].n,
    ).toBe(1);
  });
});
