import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { adminDb } from "@/db/admin";
import { withSiteDb, withUserDb, type Tx } from "@/db/client";
import { holdRequest } from "@/features/billing/held";
import { LimitReached } from "@/features/billing/limits";
import { accountWritable } from "@/features/billing/writable";
import {
  automations,
  contacts,
  customFieldDefs,
  emailMessages,
  entityTags,
  events,
  forms,
  landingPages,
  listSubscriptions,
  mailingLists,
  memberships,
  tags,
  type FormActions,
  type FormFieldKey,
  type FormItem,
} from "@/db/schema";
import { emailSchema } from "@/features/email/blocks";
import { cleanBlocks } from "@/features/email/sanitize";
import { confirmSubscriptionEmail } from "@/features/email/system-emails";
import { mailBaseUrl } from "@/features/email/tokens";
import { confirmToken } from "@/features/email/unsubscribe";
import { requirePermission } from "@/features/members/permissions";
import {
  findOrCreatePerson,
  grantFromSite,
} from "@/features/site-api/contacts";
import { STAGES } from "@/features/stages/stages";
import { recordTimeline } from "@/features/timeline/service";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { provinceCode } from "@/lib/italy";
import { normalizeEmail, normalizePhone } from "@/lib/normalize";
import type { ServiceCtx } from "@/lib/service-ctx";
import { runFormActions } from "./form-actions";
import {
  CRM_FIELDS,
  MAX_FORM_FIELDS,
  publicFields,
  type CustomDef,
  type PublicField,
} from "./form-fields";
import { emailDomainReceives, MIN_FILL_MS, turnstilePasses } from "./form-spam";

// Forms (tappa 13, Tasks 1, 2 and 6): the fields the business chooses (also its custom fields), the consents, what
// happens after a submission and the anti-spam checks. Today's forms became forms like these (choice 3A): same id,
// same pasted code, same four fields.

export type FormRow = {
  id: string;
  name: string;
  items: FormItem[];
  actions: FormActions;
  requireConsentEmail: boolean;
  consentText: string | null;
  privacyUrl: string | null;
  tagId: string | null;
  listId: string | null;
  successMessage: string;
  active: boolean;
  spamBlocked: number;
};

const https = z
  .string()
  .trim()
  .max(500)
  .refine(
    (v) => /^https:\/\/\S+$/.test(v),
    "Il collegamento deve iniziare con https://",
  );
const optionalId = z
  .uuid()
  .nullish()
  .transform((v) => v ?? null);

const itemSchema = z.object({
  key: z
    .string()
    .refine(
      (k) =>
        CRM_FIELDS.some((f) => f.key === k) ||
        /^custom:[a-z0-9_]{1,60}$/.test(k),
      "Campo non valido",
    )
    .transform((k) => k as FormFieldKey),
  label: z
    .string()
    .trim()
    .min(1, "Ogni campo ha bisogno di un’etichetta")
    .max(80),
  required: z.boolean().default(false),
  help: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => v || undefined),
});

const actionsSchema = z
  .object({
    stage: z.enum(STAGES).optional(),
    automationId: z.uuid().optional(),
    task: z
      .object({
        title: z
          .string()
          .trim()
          .min(1, "Scrivi il titolo dell’attività")
          .max(200),
        assignedUserId: z.uuid().nullable(),
        inDays: z.number().int().min(0).max(60),
      })
      .optional(),
    thankYou: emailSchema.optional(),
    redirectUrl: https.optional(),
    eventId: z.uuid().optional(),
    createDeal: z.boolean().optional(),
  })
  .default({});

const formInput = z.object({
  name: z.string().trim().min(1, "Dai un nome al modulo").max(80),
  items: z
    .array(itemSchema)
    .min(1, "Scegli almeno un campo")
    .max(MAX_FORM_FIELDS, `Un modulo ha al massimo ${MAX_FORM_FIELDS} campi`)
    .refine(
      (items) => new Set(items.map((i) => i.key)).size === items.length,
      "Un campo è stato scelto due volte",
    )
    .refine(
      (items) => items.some((i) => i.key === "email" || i.key === "phone"),
      "Il modulo deve chiedere almeno l’email o il telefono",
    ),
  requireConsentEmail: z.boolean().default(false),
  consentText: z
    .string()
    .trim()
    .max(2000)
    .nullish()
    .transform((v) => v || null),
  privacyUrl: https.nullish().transform((v) => v || null),
  tagId: optionalId,
  listId: optionalId,
  successMessage: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => v || "Grazie! Ti ricontatteremo presto."),
  active: z.boolean().default(true),
  actions: actionsSchema,
});
export type FormInput = z.input<typeof formInput>;

const columns = {
  id: forms.id,
  name: forms.name,
  items: forms.items,
  actions: forms.actions,
  requireConsentEmail: forms.requireConsentEmail,
  consentText: forms.consentText,
  privacyUrl: forms.privacyUrl,
  tagId: forms.tagId,
  listId: forms.listId,
  successMessage: forms.successMessage,
  active: forms.active,
  spamBlocked: forms.spamBlocked,
};

export async function listForms(tx: Tx, accountId: string): Promise<FormRow[]> {
  return tx
    .select(columns)
    .from(forms)
    .where(eq(forms.accountId, accountId))
    .orderBy(asc(forms.createdAt));
}

export async function getForm(
  tx: Tx,
  accountId: string,
  id: string,
): Promise<FormRow | null> {
  const [f] = await tx
    .select(columns)
    .from(forms)
    .where(and(eq(forms.accountId, accountId), eq(forms.id, id)));
  return f ?? null;
}

const found = async (
  tx: Tx,
  table: typeof tags | typeof mailingLists | typeof events,
  accountId: string,
  id: string,
) =>
  (
    await tx
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.accountId, accountId), eq(table.id, id)))
  ).length > 0;

async function checked(
  tx: Tx,
  accountId: string,
  input: FormInput,
): Promise<ActionResult<z.output<typeof formInput>>> {
  const parsed = formInput.safeParse(input);
  if (!parsed.success)
    return fail(
      parsed.error.issues[0]?.message ?? "Modulo non valido",
      "invalid",
    );
  const d = parsed.data;
  // Consents as the law asks (Task 1): the link to the privacy notice on every form that collects data.
  if (!d.privacyUrl)
    return fail(
      "Aggiungi il link alla tua informativa privacy: va mostrato sotto il modulo",
      "invalid",
    );
  if ((d.requireConsentEmail || d.listId) && !d.consentText)
    return fail(
      "Scrivi il testo del consenso alle email che la persona deve accettare",
      "invalid",
    );
  if (d.tagId && !(await found(tx, tags, accountId, d.tagId)))
    return fail("Etichetta non trovata", "not_found");
  if (d.listId && !(await found(tx, mailingLists, accountId, d.listId)))
    return fail("Lista non trovata", "not_found");
  const custom = d.items
    .filter((i) => i.key.startsWith("custom:"))
    .map((i) => i.key.slice(7));
  if (custom.length) {
    const defs = await tx
      .select({ key: customFieldDefs.key })
      .from(customFieldDefs)
      .where(
        and(
          eq(customFieldDefs.accountId, accountId),
          eq(customFieldDefs.objectType, "contact"),
        ),
      );
    if (custom.some((k) => !defs.some((x) => x.key === k)))
      return fail("Un campo personalizzato scelto non esiste più", "invalid");
  }
  const a = d.actions;
  if (a.eventId && !(await found(tx, events, accountId, a.eventId)))
    return fail("Evento non trovato", "not_found");
  if (a.automationId) {
    const [auto] = await tx
      .select({ trigger: automations.trigger })
      .from(automations)
      .where(
        and(
          eq(automations.accountId, accountId),
          eq(automations.id, a.automationId),
        ),
      );
    if (!auto) return fail("Automazione non trovata", "not_found");
    if ((auto.trigger as { type?: string }).type !== "manual")
      return fail(
        "Si può scegliere solo un’automazione che parte a mano; le altre partono da sole con “Ha compilato un modulo”",
        "invalid",
      );
  }
  if (a.task?.assignedUserId) {
    const [m] = await tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.accountId, accountId),
          eq(memberships.userId, a.task.assignedUserId),
        ),
      );
    if (!m)
      return fail(
        "La persona a cui assegnare l’attività non fa parte del team",
        "invalid",
      );
  }
  if (a.thankYou)
    a.thankYou = { ...a.thankYou, blocks: cleanBlocks(a.thankYou.blocks) };
  return ok(d);
}

export async function createFormFor(
  ctx: ServiceCtx,
  input: FormInput,
): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, "sites", "edit");
  if (denied) return denied;
  return withUserDb(ctx.userId, async (tx) => {
    const c = await checked(tx, ctx.accountId, input);
    if (!c.ok) return c;
    const [row] = await tx
      .insert(forms)
      .values({ ...c.data, accountId: ctx.accountId })
      .returning({ id: forms.id });
    return ok({ id: row.id });
  });
}

export async function updateFormFor(
  ctx: ServiceCtx,
  id: string,
  input: FormInput,
): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, "sites", "edit");
  if (denied) return denied;
  return withUserDb(ctx.userId, async (tx) => {
    const c = await checked(tx, ctx.accountId, input);
    if (!c.ok) return c;
    const updated = await tx
      .update(forms)
      .set(c.data)
      .where(and(eq(forms.accountId, ctx.accountId), eq(forms.id, id)))
      .returning({ id: forms.id });
    return updated.length ? ok(null) : fail("Modulo non trovato", "not_found");
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Public lookup: the only thing read with adminDb is which account an active form belongs to. */
async function formAccount(formId: string): Promise<string | null> {
  if (!UUID.test(formId)) return null;
  const [row] = await adminDb
    .select({ accountId: forms.accountId })
    .from(forms)
    .where(and(eq(forms.id, formId), eq(forms.active, true)));
  return row?.accountId ?? null;
}

async function contactDefs(tx: Tx, accountId: string): Promise<CustomDef[]> {
  return (await tx
    .select({
      key: customFieldDefs.key,
      label: customFieldDefs.label,
      type: customFieldDefs.type,
      options: customFieldDefs.options,
    })
    .from(customFieldDefs)
    .where(
      and(
        eq(customFieldDefs.accountId, accountId),
        eq(customFieldDefs.objectType, "contact"),
      ),
    )) as CustomDef[];
}

export type PublicForm = FormRow & { fields: PublicField[] };

/** What the public script and the landing pages need to draw the form. */
export async function publicForm(formId: string): Promise<PublicForm | null> {
  const accountId = await formAccount(formId);
  if (!accountId) return null;
  return withSiteDb(accountId, async (tx) => {
    const f = await getForm(tx, accountId, formId);
    if (!f) return null;
    return {
      ...f,
      fields: publicFields(f.items, await contactDefs(tx, accountId)),
    };
  });
}

const value = z.union([z.string().max(5000), z.boolean(), z.number()]);
/** The body of a submission: `values` from the new forms; name, email, phone and message flat from older scripts. */
const submission = z.object({
  values: z.record(z.string().max(80), value).optional(),
  name: z.string().max(5000).optional(),
  email: z.string().max(5000).optional(),
  phone: z.string().max(5000).optional(),
  message: z.string().max(5000).optional(),
  consentEmail: z.boolean().optional(),
  website: z.string().max(5000).optional(),
  /** Milliseconds between the form shown and sent (anti-spam, Task 6). */
  t: z.number().optional(),
  /** The landing page the form was sent from, and where the visitor came from (Task 7). */
  pageId: z.string().max(64).optional(),
  source: z.string().max(40).optional(),
  turnstile: z.string().max(4096).optional(),
});
type Submission = z.output<typeof submission>;

function valuesOf(s: Submission): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (const k of ["name", "email", "phone", "message"] as const)
    if (typeof s[k] === "string") out[k] = s[k]!;
  for (const [k, v] of Object.entries(s.values ?? {}))
    out[k] = typeof v === "number" ? String(v) : v;
  return out;
}

export type SubmitResult = { message: string; redirectUrl?: string };
export type SubmitOpts = { replay?: boolean; ip?: string | null };

/**
 * A visitor sends the form: the anti-spam checks, then the person is found or created (source "form") and only empty
 * fields are filled; the consent is recorded when ticked, the tag added, the answers go in the timeline, and the
 * actions after the submission run. A stopped submission is answered like a good one and saves nothing.
 */
export async function submitForm(
  formId: string,
  body: unknown,
  opts: SubmitOpts = {},
): Promise<ActionResult<SubmitResult>> {
  const accountId = await formAccount(formId);
  if (!accountId) return fail("Modulo non trovato", "not_found");
  const parsed = submission.safeParse(body);
  if (!parsed.success) return fail("Modulo non valido", "invalid");
  if (!opts.replay) {
    const spam = await spamCheck(parsed.data, opts.ip ?? null);
    if (spam === "stop") return stopSpam(accountId, formId);
    if (spam === "bad_email") {
      await withSiteDb(accountId, (tx) =>
        tx.execute(sql`select public.form_spam_blocked(${formId}::uuid)`),
      );
      return fail(
        "Controlla l’email: questo indirizzo non riceve posta",
        "invalid",
      );
    }
  }
  // Read-only or over the contacts limit (plan tappa 8): the message is put aside for the owner, the visitor is thanked.
  if (!opts.replay && !(await accountWritable(accountId)))
    return holdForm(accountId, formId, body, "read_only");
  try {
    return await saveSubmission(accountId, formId, parsed.data);
  } catch (e) {
    if (e instanceof LimitReached && !opts.replay)
      return holdForm(accountId, formId, body, "limit");
    throw e;
  }
}

async function spamCheck(
  s: Submission,
  ip: string | null,
): Promise<"ok" | "stop" | "bad_email"> {
  if (s.website?.trim()) return "stop";
  if (typeof s.t === "number" && s.t < MIN_FILL_MS) return "stop";
  if (!(await turnstilePasses(s.turnstile, ip))) return "stop";
  const email = normalizeEmail(String(valuesOf(s).email ?? ""));
  if (email && !(await emailDomainReceives(email))) return "bad_email";
  return "ok";
}

async function stopSpam(
  accountId: string,
  formId: string,
): Promise<ActionResult<SubmitResult>> {
  return withSiteDb(accountId, async (tx) => {
    await tx.execute(sql`select public.form_spam_blocked(${formId}::uuid)`);
    const [f] = await tx
      .select({ successMessage: forms.successMessage })
      .from(forms)
      .where(eq(forms.id, formId));
    return ok({ message: f?.successMessage ?? "Grazie!" });
  });
}

async function holdForm(
  accountId: string,
  formId: string,
  body: unknown,
  reason: "read_only" | "limit",
): Promise<ActionResult<SubmitResult>> {
  const [form] = await withSiteDb(accountId, (tx) =>
    tx
      .select({ successMessage: forms.successMessage })
      .from(forms)
      .where(and(eq(forms.accountId, accountId), eq(forms.id, formId))),
  );
  if (!form) return fail("Modulo non trovato", "not_found");
  await holdRequest({
    accountId,
    kind: "form",
    target: formId,
    siteKeyId: null,
    body,
    reason,
  });
  return ok({ message: form.successMessage });
}

type Clean = {
  person: {
    name?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
  };
  birthDate?: string;
  city?: string;
  province?: string;
  custom: Record<string, string | number | boolean>;
  answers: { label: string; value: string }[];
  message: string | null;
};

/** Each answer checked against the field of the form; the first problem is told to the visitor. */
function cleanAnswers(
  fields: PublicField[],
  values: Record<string, string | boolean>,
): ActionResult<Clean> {
  const out: Clean = { person: {}, custom: {}, answers: [], message: null };
  for (const f of fields) {
    const raw = values[f.key];
    if (f.input === "checkbox") {
      const on = raw === true || raw === "true" || raw === "on";
      if (f.required && !on) return fail(`Spunta: ${f.label}`, "invalid");
      out.custom[f.key.slice(7)] = on;
      out.answers.push({ label: f.label, value: on ? "Sì" : "No" });
      continue;
    }
    const v = typeof raw === "string" ? raw.trim() : "";
    if (!v) {
      if (f.required) return fail(`Compila il campo “${f.label}”`, "invalid");
      continue;
    }
    const short = v.slice(0, 200);
    switch (f.key) {
      case "email": {
        const e = normalizeEmail(v);
        if (!e) return fail("L’email non è valida", "invalid");
        out.person.email = e;
        break;
      }
      case "phone": {
        const p = normalizePhone(v);
        if (!p) return fail("Il numero di telefono non è valido", "invalid");
        out.person.phone = p;
        break;
      }
      case "name":
        out.person.name = short;
        break;
      case "first_name":
        out.person.firstName = short;
        break;
      case "last_name":
        out.person.lastName = short;
        break;
      case "birth_date": {
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(v) ||
          Number.isNaN(Date.parse(v)) ||
          v > new Date().toISOString().slice(0, 10) ||
          v < "1900-01-01"
        )
          return fail("La data di nascita non è valida", "invalid");
        out.birthDate = v;
        break;
      }
      case "city":
        out.city = short;
        break;
      case "province":
        out.province = provinceCode(v) ?? short;
        break;
      case "message":
        out.message = v.slice(0, 5000);
        break;
      case "company":
        out.answers.push({ label: f.label, value: short });
        break;
      default: {
        const key = f.key.slice(7);
        if (f.input === "number") {
          const n = Number(v.replace(",", "."));
          if (!Number.isFinite(n))
            return fail(`“${f.label}” deve essere un numero`, "invalid");
          out.custom[key] = n;
        } else if (f.input === "date") {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(v))
            return fail(`“${f.label}” non è una data valida`, "invalid");
          out.custom[key] = v;
        } else if (f.input === "select") {
          if (!f.options?.includes(v))
            return fail(`Scegli una delle risposte di “${f.label}”`, "invalid");
          out.custom[key] = v;
        } else out.custom[key] = short;
        out.answers.push({ label: f.label, value: String(out.custom[key]) });
      }
    }
  }
  return ok(out);
}

async function saveSubmission(
  accountId: string,
  formId: string,
  s: Submission,
): Promise<ActionResult<SubmitResult>> {
  const values = valuesOf(s);
  const saved = await withSiteDb(accountId, async (tx) => {
    const form = await getForm(tx, accountId, formId);
    if (!form) return fail("Modulo non trovato", "not_found");
    const fields = publicFields(form.items, await contactDefs(tx, accountId));
    const c = cleanAnswers(fields, values);
    if (!c.ok) return c;
    const { person } = c.data;
    if (!person.email && !person.phone) {
      const askEmail = fields.some((f) => f.key === "email");
      const askPhone = fields.some((f) => f.key === "phone");
      return fail(
        askEmail && askPhone
          ? "Scrivi l’email o il telefono"
          : askEmail
            ? "Scrivi l’email"
            : "Scrivi il telefono",
        "invalid",
      );
    }
    if (form.requireConsentEmail && !s.consentEmail)
      return fail("Per inviare il modulo serve il consenso", "invalid");
    const site = { accountId };
    // Someone new from a newsletter signup starts as Iscritto; from any other form as Lead (tappa 10, Task 3).
    const { contactId } = await findOrCreatePerson(
      tx,
      site,
      { ...person, email: person.email, phone: person.phone },
      "form",
      form.listId ? "subscriber" : "lead",
    );
    await fillEmpty(tx, accountId, contactId, c.data);
    // With a mailing list the consent is recorded by the confirmation click (double opt-in), not now.
    if (form.listId) {
      if (s.consentEmail && person.email)
        await askConfirmation(tx, accountId, form, contactId, person.email);
    } else if (s.consentEmail && form.consentText) {
      await grantFromSite(
        tx,
        site,
        contactId,
        "email_marketing",
        form.consentText,
        `Modulo: ${form.name}`,
      );
    }
    if (form.tagId) {
      await tx
        .insert(entityTags)
        .values({
          accountId,
          tagId: form.tagId,
          entityType: "contact",
          entityId: contactId,
        })
        .onConflictDoNothing();
    }
    const page =
      s.pageId && UUID.test(s.pageId)
        ? await pageName(tx, accountId, s.pageId)
        : null;
    await recordTimeline(tx, {
      accountId,
      entityType: "contact",
      entityId: contactId,
      kind: "form",
      actorUserId: null,
      data: {
        formId,
        formName: form.name,
        message: c.data.message,
        source: page ? "pagina" : "sito",
        list: form.listId !== null,
        ...(c.data.answers.length ? { answers: c.data.answers } : {}),
        ...(page
          ? {
              pageId: page.id,
              pageName: page.name,
              from: visitSource(s.source),
            }
          : {}),
      },
    });
    return ok({ form, contactId, email: person.email ?? null });
  });
  if (!saved.ok) return saved;
  const { form, contactId, email } = saved.data;
  await runFormActions({
    accountId,
    formId,
    formName: form.name,
    contactId,
    email,
    actions: form.actions,
  });
  return ok({
    message: form.successMessage,
    ...(form.actions.redirectUrl
      ? { redirectUrl: form.actions.redirectUrl }
      : {}),
  });
}

/** Where a visit or a submission came from, read from utm_source (Task 7). */
export function visitSource(
  raw: string | null | undefined,
): "campaign" | "social" | "qr" | "other" {
  const v = (raw ?? "").toLowerCase().trim();
  if (!v) return "other";
  if (v === "qr" || v === "qrcode" || v === "qr-code") return "qr";
  if (["email", "newsletter", "campagna", "campaign", "crm"].includes(v))
    return "campaign";
  if (
    [
      "facebook",
      "instagram",
      "fb",
      "ig",
      "social",
      "whatsapp",
      "tiktok",
      "linkedin",
      "x",
      "twitter",
      "youtube",
    ].includes(v)
  )
    return "social";
  return "other";
}

async function pageName(tx: Tx, accountId: string, pageId: string) {
  const [p] = await tx
    .select({ id: landingPages.id, name: landingPages.name })
    .from(landingPages)
    .where(
      and(eq(landingPages.accountId, accountId), eq(landingPages.id, pageId)),
    );
  return p ?? null;
}

/** Birth date, city, province and custom fields: only what is still empty (what the business wrote stays). */
async function fillEmpty(
  tx: Tx,
  accountId: string,
  contactId: string,
  c: Clean,
) {
  if (
    !c.birthDate &&
    !c.city &&
    !c.province &&
    Object.keys(c.custom).length === 0
  )
    return;
  const [row] = await tx
    .select({
      birthDate: contacts.birthDate,
      address: contacts.address,
      custom: contacts.custom,
    })
    .from(contacts)
    .where(and(eq(contacts.accountId, accountId), eq(contacts.id, contactId)));
  if (!row) return;
  const set: Partial<typeof contacts.$inferInsert> = {};
  if (c.birthDate && !row.birthDate) set.birthDate = c.birthDate;
  const address = { ...row.address };
  if (c.city && !address.city) address.city = c.city;
  if (c.province && !address.province) address.province = c.province;
  if (
    address.city !== row.address.city ||
    address.province !== row.address.province
  )
    set.address = address;
  const custom = { ...row.custom };
  for (const [k, v] of Object.entries(c.custom))
    if (custom[k] === undefined || custom[k] === null || custom[k] === "")
      custom[k] = v;
  if (
    Object.keys(custom).length !== Object.keys(row.custom).length ||
    Object.entries(custom).some(([k, v]) => row.custom[k] !== v)
  )
    set.custom = custom;
  if (Object.keys(set).length)
    await tx.update(contacts).set(set).where(eq(contacts.id, contactId));
}

/**
 * Subscription from the form: "pending" with a fresh confirmation link, and the confirmation email in the queue.
 * A person who left the list comes back this way only (a new explicit request, confirmed again).
 */
async function askConfirmation(
  tx: Tx,
  accountId: string,
  form: FormRow,
  contactId: string,
  email: string,
) {
  const [list] = await tx
    .select({ id: mailingLists.id, name: mailingLists.name })
    .from(mailingLists)
    .where(
      and(
        eq(mailingLists.accountId, accountId),
        eq(mailingLists.id, form.listId!),
      ),
    );
  if (!list) return;
  const [current] = await tx
    .select({ id: listSubscriptions.id, status: listSubscriptions.status })
    .from(listSubscriptions)
    .where(
      and(
        eq(listSubscriptions.listId, list.id),
        eq(listSubscriptions.contactId, contactId),
      ),
    );
  if (current?.status === "subscribed") return;
  const { hash, token } = confirmToken();
  let subscriptionId: string;
  if (current) {
    await tx
      .update(listSubscriptions)
      .set({
        status: "pending",
        source: "form",
        formId: form.id,
        confirmTokenHash: hash,
      })
      .where(eq(listSubscriptions.id, current.id));
    subscriptionId = current.id;
  } else {
    const [row] = await tx
      .insert(listSubscriptions)
      .values({
        accountId,
        listId: list.id,
        contactId,
        status: "pending",
        source: "form",
        formId: form.id,
        confirmTokenHash: hash,
      })
      .returning({ id: listSubscriptions.id });
    subscriptionId = row.id;
  }
  // {{attivita}} is filled by the worker with the business name (the site role does not read accounts).
  const content = confirmSubscriptionEmail({
    list: list.name,
    business: "{{attivita}}",
    url: `${mailBaseUrl()}/conferma/${token(subscriptionId)}`,
  });
  await tx
    .insert(emailMessages)
    .values({
      accountId,
      contactId,
      toEmail: email,
      kind: "confirm",
      subject: content.subject,
      body: content,
    });
}
