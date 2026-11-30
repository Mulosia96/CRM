import 'server-only'
import type { Stage } from '@/features/stages/stages'
import { checkLimit } from '@/features/billing/limits'
import { and, asc, count, desc, eq, isNull, ne, sql, type SQL } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { companies, contactCompanies, contacts, type Address, type CustomValues } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { escapeLike } from '@/lib/sql-helpers'
import type { ListOptions } from '@/features/contacts/service'
import { checkCustomValues } from '@/features/custom-fields/apply'
import { recordTimeline } from '@/features/timeline/service'
import { companyInput, type CompanyInput } from './schema'
import { requirePermission } from '@/features/members/permissions'

export type CompanyRow = {
  id: string
  name: string
  vatNumber: string | null
  vatCountry: string
  priceListId: string | null
  taxCode: string | null
  email: string | null
  phone: string | null
  website: string | null
  industry: string | null
  annualRevenueCents: number | null
  notes: string | null
  stage: Stage
  address: Address
  custom: CustomValues
  createdAt: Date
  updatedAt: Date
}

const columns = {
  id: companies.id,
  name: companies.name,
  vatNumber: companies.vatNumber,
  vatCountry: companies.vatCountry,
  priceListId: companies.priceListId,
  taxCode: companies.taxCode,
  email: companies.email,
  phone: companies.phone,
  website: companies.website,
  industry: companies.industry,
  annualRevenueCents: companies.annualRevenueCents,
  notes: companies.notes,
  stage: companies.stage,
  address: companies.address,
  custom: companies.custom,
  createdAt: companies.createdAt,
  updatedAt: companies.updatedAt,
}

const SORTABLE = { name: companies.name, createdAt: companies.createdAt, updatedAt: companies.updatedAt } as const

export function companyTextMatch(q: string): SQL | undefined {
  const text = q.trim().toLowerCase()
  return text ? sql`${companies.searchText} ilike ${'%' + escapeLike(text) + '%'}` : undefined
}

export async function listCompanies(tx: Tx, accountId: string, opts: ListOptions): Promise<{ rows: CompanyRow[]; total: number }> {
  const where = and(eq(companies.accountId, accountId), isNull(companies.deletedAt), opts.q ? companyTextMatch(opts.q) : undefined, opts.where)
  const sortColumn = SORTABLE[opts.sort?.column as keyof typeof SORTABLE] ?? companies.createdAt
  const order = opts.sort?.dir === 'asc' ? asc(sortColumn) : desc(sortColumn)
  const [rows, [{ total }]] = await Promise.all([
    tx
      .select(columns)
      .from(companies)
      .where(where)
      .orderBy(order, asc(companies.id))
      .limit(opts.pageSize)
      .offset((Math.max(opts.page, 1) - 1) * opts.pageSize),
    tx.select({ total: count() }).from(companies).where(where),
  ])
  return { rows, total }
}

/** Companies saved before the partita IVA became required (tappa 10, Task 2) and still without it. */
export async function countWithoutVat(tx: Tx, accountId: string): Promise<number> {
  const [{ n }] = await tx
    .select({ n: count() })
    .from(companies)
    .where(and(eq(companies.accountId, accountId), isNull(companies.deletedAt), sql`coalesce(${companies.vatNumber}, '') = ''`))
  return n
}

export async function getCompany(tx: Tx, accountId: string, id: string): Promise<CompanyRow | null> {
  const [row] = await tx
    .select(columns)
    .from(companies)
    .where(and(eq(companies.accountId, accountId), eq(companies.id, id), isNull(companies.deletedAt)))
  return row ?? null
}

/** Another company of the account (not in the bin) with the same partita IVA: the form says so and links to it. */
async function sameVat(tx: Tx, accountId: string, vat: string, country: string, exceptId?: string) {
  const [row] = await tx
    .select({ id: companies.id, name: companies.name })
    .from(companies)
    .where(
      and(
        eq(companies.accountId, accountId),
        eq(companies.vatNumber, vat),
        eq(companies.vatCountry, country),
        isNull(companies.deletedAt),
        exceptId ? ne(companies.id, exceptId) : undefined,
      ),
    )
    .limit(1)
  return row ? fail(`C’è già un’azienda con questa partita IVA: ${row.name}`, 'conflict', { id: row.id }) : null
}

export async function createCompanyFor(ctx: ServiceCtx, input: CompanyInput): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const parsed = companyInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  const { custom, annualRevenue, ...rest } = parsed.data
  const data = annualRevenue === undefined ? rest : { ...rest, annualRevenueCents: annualRevenue }
  const over = await checkLimit(ctx.accountId, 'contacts')
  if (over) return over
  return withUserDb(ctx.userId, async tx => {
    const dup = await sameVat(tx, ctx.accountId, data.vatNumber, data.vatCountry)
    if (dup) return dup
    const checked = await checkCustomValues(tx, ctx.accountId, 'company', custom)
    if (!checked.ok) return fail(checked.error, 'invalid')
    const [row] = await tx
      .insert(companies)
      .values({ ...data, custom: checked.values ?? {}, accountId: ctx.accountId, createdBy: ctx.userId })
      .returning({ id: companies.id })
    await recordTimeline(tx, { accountId: ctx.accountId, entityType: 'company', entityId: row.id, kind: 'created', actorUserId: ctx.userId })
    return ok({ id: row.id })
  })
}

export async function updateCompanyFor(ctx: ServiceCtx, id: string, input: CompanyInput): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const parsed = companyInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  const { custom, annualRevenue, ...rest } = parsed.data
  const data = annualRevenue === undefined ? rest : { ...rest, annualRevenueCents: annualRevenue }
  return withUserDb(ctx.userId, async tx => {
    const dup = await sameVat(tx, ctx.accountId, data.vatNumber, data.vatCountry, id)
    if (dup) return dup
    const checked = await checkCustomValues(tx, ctx.accountId, 'company', custom)
    if (!checked.ok) return fail(checked.error, 'invalid')
    const updated = await tx
      .update(companies)
      .set(checked.values === undefined ? data : { ...data, custom: checked.values })
      .where(and(eq(companies.accountId, ctx.accountId), eq(companies.id, id), isNull(companies.deletedAt)))
      .returning({ id: companies.id })
    if (updated.length === 0) return fail('Azienda non trovata', 'not_found')
    await recordTimeline(tx, { accountId: ctx.accountId, entityType: 'company', entityId: id, kind: 'updated', actorUserId: ctx.userId })
    return ok({ id })
  })
}

/** Links a person to a company; marking it primary clears the previous primary company. */
export async function linkContactCompanyFor(
  ctx: ServiceCtx,
  contactId: string,
  companyId: string,
  role: string | null,
  isPrimary: boolean,
): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const cleanRole = role?.trim() || null
  return withUserDb(ctx.userId, async tx => {
    const [contact] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, contactId), eq(contacts.accountId, ctx.accountId)))
    const [company] = await tx
      .select({ id: companies.id })
      .from(companies)
      .where(and(eq(companies.id, companyId), eq(companies.accountId, ctx.accountId)))
    if (!contact || !company) return fail('Contatto o azienda non trovati', 'not_found')
    if (isPrimary) {
      await tx
        .update(contactCompanies)
        .set({ isPrimary: false })
        .where(and(eq(contactCompanies.contactId, contactId), ne(contactCompanies.companyId, companyId)))
    }
    await tx
      .insert(contactCompanies)
      .values({ accountId: ctx.accountId, contactId, companyId, role: cleanRole, isPrimary })
      .onConflictDoUpdate({
        target: [contactCompanies.contactId, contactCompanies.companyId],
        set: { role: cleanRole, isPrimary },
      })
    const [{ name }] = await tx.select({ name: companies.name }).from(companies).where(eq(companies.id, companyId))
    await recordTimeline(tx, {
      accountId: ctx.accountId,
      entityType: 'contact',
      entityId: contactId,
      kind: 'company_linked',
      actorUserId: ctx.userId,
      data: { companyId, companyName: name, role: cleanRole, isPrimary },
    })
    return ok(null)
  })
}

export async function unlinkContactCompanyFor(ctx: ServiceCtx, contactId: string, companyId: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  await withUserDb(ctx.userId, tx =>
    tx
      .delete(contactCompanies)
      .where(and(eq(contactCompanies.accountId, ctx.accountId), eq(contactCompanies.contactId, contactId), eq(contactCompanies.companyId, companyId))),
  )
  return ok(null)
}

export type CompanyLink = { companyId: string; name: string; role: string | null; isPrimary: boolean }
export type PersonLink = { contactId: string; firstName: string | null; lastName: string | null; role: string | null; isPrimary: boolean }

export async function companiesOfContact(tx: Tx, accountId: string, contactId: string): Promise<CompanyLink[]> {
  return tx
    .select({ companyId: companies.id, name: companies.name, role: contactCompanies.role, isPrimary: contactCompanies.isPrimary })
    .from(contactCompanies)
    .innerJoin(companies, eq(companies.id, contactCompanies.companyId))
    .where(and(eq(contactCompanies.accountId, accountId), eq(contactCompanies.contactId, contactId), isNull(companies.deletedAt)))
    .orderBy(desc(contactCompanies.isPrimary), asc(companies.name))
}

export async function peopleOfCompany(tx: Tx, accountId: string, companyId: string): Promise<PersonLink[]> {
  return tx
    .select({
      contactId: contacts.id,
      firstName: contacts.firstName,
      lastName: contacts.lastName,
      role: contactCompanies.role,
      isPrimary: contactCompanies.isPrimary,
    })
    .from(contactCompanies)
    .innerJoin(contacts, eq(contacts.id, contactCompanies.contactId))
    .where(and(eq(contactCompanies.accountId, accountId), eq(contactCompanies.companyId, companyId), isNull(contacts.deletedAt)))
    .orderBy(asc(contacts.lastName), asc(contacts.firstName))
}
