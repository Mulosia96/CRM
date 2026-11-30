import 'server-only'
import type { Stage } from '@/features/stages/stages'
import { checkLimit } from '@/features/billing/limits'
import { and, asc, count, desc, eq, isNull, sql, type SQL } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { contacts, type Address, type CustomValues } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { escapeLike } from '@/lib/sql-helpers'
import { checkCustomValues } from '@/features/custom-fields/apply'
import { recordTimeline } from '@/features/timeline/service'
import { DEFAULT_NOTICE, recordConsent } from '@/features/gdpr/consents'
import { findDuplicateContacts, type DuplicateMatch } from './duplicates'
import { contactInput, type ContactInput } from './schema'
import { requirePermission } from '@/features/members/permissions'

export type ContactRow = {
  id: string
  firstName: string | null
  lastName: string | null
  email: string | null
  phone: string | null
  birthDate: string | null
  address: Address
  notes: string | null
  stage: Stage
  source: string
  custom: CustomValues
  createdAt: Date
  updatedAt: Date
}

export type ListOptions = {
  q?: string
  page: number
  pageSize: number
  sort?: { column: string; dir: 'asc' | 'desc' }
  where?: SQL
}

const SORTABLE = {
  firstName: contacts.firstName,
  lastName: contacts.lastName,
  email: contacts.email,
  createdAt: contacts.createdAt,
  updatedAt: contacts.updatedAt,
} as const

const columns = {
  id: contacts.id,
  firstName: contacts.firstName,
  lastName: contacts.lastName,
  email: contacts.email,
  phone: contacts.phone,
  birthDate: contacts.birthDate,
  address: contacts.address,
  notes: contacts.notes,
  stage: contacts.stage,
  source: contacts.source,
  custom: contacts.custom,
  createdAt: contacts.createdAt,
  updatedAt: contacts.updatedAt,
}

/** Free-text match on name, email and phone; digits also match phones written with spaces. */
export function contactTextMatch(q: string): SQL | undefined {
  const text = q.trim().toLowerCase()
  if (!text) return undefined
  const digits = text.replace(/\D/g, '')
  const byText = sql`${contacts.searchText} ilike ${'%' + escapeLike(text) + '%'}`
  if (digits.length >= 3) {
    return sql`(${byText} or regexp_replace(coalesce(${contacts.phone}, ''), '\\D', '', 'g') like ${'%' + digits + '%'})`
  }
  return byText
}

export async function listContacts(tx: Tx, accountId: string, opts: ListOptions): Promise<{ rows: ContactRow[]; total: number }> {
  const where = and(eq(contacts.accountId, accountId), isNull(contacts.deletedAt), opts.q ? contactTextMatch(opts.q) : undefined, opts.where)
  const sortColumn = SORTABLE[opts.sort?.column as keyof typeof SORTABLE] ?? contacts.createdAt
  const order = opts.sort?.dir === 'asc' ? asc(sortColumn) : desc(sortColumn)
  const [rows, [{ total }]] = await Promise.all([
    tx
      .select(columns)
      .from(contacts)
      .where(where)
      .orderBy(order, asc(contacts.id))
      .limit(opts.pageSize)
      .offset((Math.max(opts.page, 1) - 1) * opts.pageSize),
    tx.select({ total: count() }).from(contacts).where(where),
  ])
  return { rows, total }
}

export async function getContact(tx: Tx, accountId: string, id: string): Promise<ContactRow | null> {
  const [row] = await tx
    .select(columns)
    .from(contacts)
    .where(and(eq(contacts.accountId, accountId), eq(contacts.id, id), isNull(contacts.deletedAt)))
  return row ?? null
}

const DUPLICATE_MESSAGE = 'Esiste già un contatto con questa email o questo telefono'

export async function createContactFor(ctx: ServiceCtx, input: ContactInput): Promise<ActionResult<{ id: string; duplicates: DuplicateMatch[] }>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const parsed = contactInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  const { force, custom, consentEmail, ...data } = parsed.data
  const over = await checkLimit(ctx.accountId, 'contacts')
  if (over) return over
  return withUserDb(ctx.userId, async tx => {
    const checked = await checkCustomValues(tx, ctx.accountId, 'contact', custom)
    if (!checked.ok) return fail(checked.error, 'invalid')
    const duplicates = await findDuplicateContacts(tx, ctx.accountId, data)
    if (duplicates.length > 0 && !force) return fail(DUPLICATE_MESSAGE, 'conflict', duplicates)
    const [row] = await tx
      .insert(contacts)
      .values({ ...data, custom: checked.values ?? {}, accountId: ctx.accountId, source: 'manual', createdBy: ctx.userId })
      .returning({ id: contacts.id })
    await recordTimeline(tx, { accountId: ctx.accountId, entityType: 'contact', entityId: row.id, kind: 'created', actorUserId: ctx.userId })
    if (consentEmail) await recordConsent(tx, ctx, row.id, 'email_marketing', 'granted', consentEmail.source, DEFAULT_NOTICE.email_marketing)
    return ok({ id: row.id, duplicates })
  })
}

export async function updateContactFor(ctx: ServiceCtx, id: string, input: ContactInput): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const parsed = contactInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- consent is recorded from the privacy box, not by editing
  const { force, custom, consentEmail, ...data } = parsed.data
  return withUserDb(ctx.userId, async tx => {
    const checked = await checkCustomValues(tx, ctx.accountId, 'contact', custom)
    if (!checked.ok) return fail(checked.error, 'invalid')
    const duplicates = await findDuplicateContacts(tx, ctx.accountId, data, id)
    if (duplicates.length > 0 && !force) return fail(DUPLICATE_MESSAGE, 'conflict', duplicates)
    const updated = await tx
      .update(contacts)
      .set(checked.values === undefined ? data : { ...data, custom: checked.values })
      .where(and(eq(contacts.accountId, ctx.accountId), eq(contacts.id, id), isNull(contacts.deletedAt)))
      .returning({ id: contacts.id })
    if (updated.length === 0) return fail('Contatto non trovato', 'not_found')
    await recordTimeline(tx, { accountId: ctx.accountId, entityType: 'contact', entityId: id, kind: 'updated', actorUserId: ctx.userId })
    return ok({ id })
  })
}
