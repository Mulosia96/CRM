import 'server-only'
import { and, asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/admin'
import { withSiteDb, withUserDb, type Tx } from '@/db/client'
import { holdRequest } from '@/features/billing/held'
import { LimitReached } from '@/features/billing/limits'
import { accountWritable } from '@/features/billing/writable'
import { emailMessages, entityTags, forms, listSubscriptions, mailingLists, tags, type FormField } from '@/db/schema'
import { confirmSubscriptionEmail } from '@/features/email/system-emails'
import { mailBaseUrl } from '@/features/email/tokens'
import { confirmToken } from '@/features/email/unsubscribe'
import { requirePermission } from '@/features/members/permissions'
import { findOrCreatePerson, grantFromSite } from '@/features/site-api/contacts'
import { firstIssue, sitePerson } from '@/features/site-api/schemas'
import { recordTimeline } from '@/features/timeline/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'

export const FORM_FIELDS: { key: FormField; label: string }[] = [
  { key: 'name', label: 'Nome e cognome' },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Telefono' },
  { key: 'message', label: 'Messaggio' },
]

export type FormRow = {
  id: string
  name: string
  fields: FormField[]
  requireConsentEmail: boolean
  consentText: string | null
  tagId: string | null
  listId: string | null
  successMessage: string
  active: boolean
}

const formInput = z.object({
  name: z.string().trim().min(1, 'Dai un nome al modulo').max(80),
  fields: z
    .array(z.enum(['name', 'email', 'phone', 'message']))
    .min(1)
    .transform(f => [...new Set(f)])
    .refine(f => f.includes('email') || f.includes('phone'), 'Il modulo deve chiedere almeno l’email o il telefono'),
  requireConsentEmail: z.boolean().default(false),
  consentText: z
    .string()
    .trim()
    .max(2000)
    .nullish()
    .transform(v => v || null),
  tagId: z
    .uuid()
    .nullish()
    .transform(v => v ?? null),
  listId: z
    .uuid()
    .nullish()
    .transform(v => v ?? null),
  successMessage: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform(v => v || 'Grazie! Ti ricontatteremo presto.'),
  active: z.boolean().default(true),
})
export type FormInput = z.input<typeof formInput>

const columns = {
  id: forms.id,
  name: forms.name,
  fields: forms.fields,
  requireConsentEmail: forms.requireConsentEmail,
  consentText: forms.consentText,
  tagId: forms.tagId,
  listId: forms.listId,
  successMessage: forms.successMessage,
  active: forms.active,
}

export async function listForms(tx: Tx, accountId: string): Promise<FormRow[]> {
  return tx.select(columns).from(forms).where(eq(forms.accountId, accountId)).orderBy(asc(forms.createdAt))
}

async function checked(tx: Tx, accountId: string, input: FormInput): Promise<ActionResult<z.output<typeof formInput>>> {
  const parsed = formInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Modulo non valido', 'invalid')
  if (parsed.data.requireConsentEmail && !parsed.data.consentText) return fail('Scrivi il testo del consenso che la persona deve accettare', 'invalid')
  if (parsed.data.tagId) {
    const [t] = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.accountId, accountId), eq(tags.id, parsed.data.tagId)))
    if (!t) return fail('Etichetta non trovata', 'not_found')
  }
  return ok(parsed.data)
}

export async function createFormFor(ctx: ServiceCtx, input: FormInput): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'sites', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const c = await checked(tx, ctx.accountId, input)
    if (!c.ok) return c
    const [row] = await tx
      .insert(forms)
      .values({ ...c.data, accountId: ctx.accountId })
      .returning({ id: forms.id })
    return ok({ id: row.id })
  })
}

export async function updateFormFor(ctx: ServiceCtx, id: string, input: FormInput): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'sites', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const c = await checked(tx, ctx.accountId, input)
    if (!c.ok) return c
    const updated = await tx
      .update(forms)
      .set(c.data)
      .where(and(eq(forms.accountId, ctx.accountId), eq(forms.id, id)))
      .returning({ id: forms.id })
    return updated.length ? ok(null) : fail('Modulo non trovato', 'not_found')
  })
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Public lookup: the only thing read with adminDb is which account an active form belongs to. */
async function formAccount(formId: string): Promise<string | null> {
  if (!UUID.test(formId)) return null
  const [row] = await adminDb
    .select({ accountId: forms.accountId })
    .from(forms)
    .where(and(eq(forms.id, formId), eq(forms.active, true)))
  return row?.accountId ?? null
}

/** What the public script needs to draw the form. */
export async function publicForm(formId: string): Promise<FormRow | null> {
  const accountId = await formAccount(formId)
  if (!accountId) return null
  return withSiteDb(accountId, async tx => {
    const [f] = await tx
      .select(columns)
      .from(forms)
      .where(and(eq(forms.accountId, accountId), eq(forms.id, formId)))
    return f ?? null
  })
}

const submission = sitePerson.extend({
  message: z.string().trim().max(5000, 'Il messaggio è troppo lungo').optional(),
  consentEmail: z.boolean().optional(),
  website: z.string().optional(),
})

/**
 * A visitor sends the form: the person is found or created (source "form"), the email consent
 * is recorded when ticked, the form's tag is added, and the message goes in the timeline.
 * A filled hidden "website" field means a bot: answered ok, nothing saved.
 */
export async function submitForm(formId: string, body: unknown, opts: { replay?: boolean } = {}): Promise<ActionResult<{ message: string }>> {
  const accountId = await formAccount(formId)
  if (!accountId) return fail('Modulo non trovato', 'not_found')
  // Read-only or over the contacts limit (plan tappa 8): the message is put aside for the owner, the visitor is thanked.
  if (!opts.replay && !(await accountWritable(accountId))) return holdForm(accountId, formId, body, 'read_only')
  try {
    return await saveSubmission(accountId, formId, body)
  } catch (e) {
    if (e instanceof LimitReached && !opts.replay) return holdForm(accountId, formId, body, 'limit')
    throw e
  }
}

async function holdForm(accountId: string, formId: string, body: unknown, reason: 'read_only' | 'limit'): Promise<ActionResult<{ message: string }>> {
  const [form] = await withSiteDb(accountId, tx =>
    tx
      .select({ successMessage: forms.successMessage })
      .from(forms)
      .where(and(eq(forms.accountId, accountId), eq(forms.id, formId))),
  )
  if (!form) return fail('Modulo non trovato', 'not_found')
  const parsed = submission.safeParse(body)
  if (!parsed.success) return fail(firstIssue(parsed.error), 'invalid')
  if (parsed.data.website?.trim()) return ok({ message: form.successMessage })
  await holdRequest({ accountId, kind: 'form', target: formId, siteKeyId: null, body, reason })
  return ok({ message: form.successMessage })
}

async function saveSubmission(accountId: string, formId: string, body: unknown): Promise<ActionResult<{ message: string }>> {
  const parsed = submission.safeParse(body)
  if (!parsed.success) return fail(firstIssue(parsed.error), 'invalid')
  const { message, consentEmail, website, ...person } = parsed.data
  return withSiteDb(accountId, async tx => {
    const [form] = await tx
      .select(columns)
      .from(forms)
      .where(and(eq(forms.accountId, accountId), eq(forms.id, formId)))
    if (!form) return fail('Modulo non trovato', 'not_found')
    if (website?.trim()) return ok({ message: form.successMessage })
    const asked = new Set(form.fields)
    const p = {
      name: asked.has('name') ? person.name : undefined,
      email: asked.has('email') ? person.email : undefined,
      phone: asked.has('phone') ? person.phone : undefined,
    }
    if (!p.email && !p.phone)
      return fail(
        asked.has('email') && asked.has('phone') ? 'Scrivi l’email o il telefono' : asked.has('email') ? 'Scrivi l’email' : 'Scrivi il telefono',
        'invalid',
      )
    if (form.requireConsentEmail && !consentEmail) return fail('Per inviare il modulo serve il consenso', 'invalid')
    const site = { accountId }
    // Someone new from a newsletter signup starts as Iscritto; from any other form as Lead (tappa 10, Task 3).
    const { contactId } = await findOrCreatePerson(tx, site, p, 'form', form.listId ? 'subscriber' : 'lead')
    // With a mailing list the consent is recorded by the confirmation click (double opt-in), not now.
    if (form.listId) {
      if (consentEmail && p.email) await askConfirmation(tx, accountId, form, contactId, p.email)
    } else if (consentEmail && form.consentText) {
      await grantFromSite(tx, site, contactId, 'email_marketing', form.consentText, `Modulo: ${form.name}`)
    }
    if (form.tagId) {
      await tx.insert(entityTags).values({ accountId, tagId: form.tagId, entityType: 'contact', entityId: contactId }).onConflictDoNothing()
    }
    await recordTimeline(tx, {
      accountId,
      entityType: 'contact',
      entityId: contactId,
      kind: 'form',
      actorUserId: null,
      data: { formId, formName: form.name, message: asked.has('message') ? (message ?? null) : null, source: 'sito', list: form.listId !== null },
    })
    return ok({ message: form.successMessage })
  })
}

/**
 * Subscription from the form: "pending" with a fresh confirmation link, and the confirmation email in the queue.
 * A person who left the list comes back this way only (a new explicit request, confirmed again).
 */
async function askConfirmation(tx: Tx, accountId: string, form: FormRow, contactId: string, email: string) {
  const [list] = await tx
    .select({ id: mailingLists.id, name: mailingLists.name })
    .from(mailingLists)
    .where(and(eq(mailingLists.accountId, accountId), eq(mailingLists.id, form.listId!)))
  if (!list) return
  const [current] = await tx
    .select({ id: listSubscriptions.id, status: listSubscriptions.status })
    .from(listSubscriptions)
    .where(and(eq(listSubscriptions.listId, list.id), eq(listSubscriptions.contactId, contactId)))
  if (current?.status === 'subscribed') return
  const { hash, token } = confirmToken()
  let subscriptionId: string
  if (current) {
    await tx
      .update(listSubscriptions)
      .set({ status: 'pending', source: 'form', formId: form.id, confirmTokenHash: hash })
      .where(eq(listSubscriptions.id, current.id))
    subscriptionId = current.id
  } else {
    const [row] = await tx
      .insert(listSubscriptions)
      .values({ accountId, listId: list.id, contactId, status: 'pending', source: 'form', formId: form.id, confirmTokenHash: hash })
      .returning({ id: listSubscriptions.id })
    subscriptionId = row.id
  }
  // {{attivita}} is filled by the worker with the business name (the site role does not read accounts).
  const content = confirmSubscriptionEmail({ list: list.name, business: '{{attivita}}', url: `${mailBaseUrl()}/conferma/${token(subscriptionId)}` })
  await tx.insert(emailMessages).values({ accountId, contactId, toEmail: email, kind: 'confirm', subject: content.subject, body: content })
}
