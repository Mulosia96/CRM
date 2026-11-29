import 'server-only'
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { accounts, companies, contacts, deals, emailSettings, quoteCounters, quoteLines, quotes, type BusinessData, type QuoteStatus } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { formatEuro } from '@/lib/money'
import { romeDay } from '@/lib/rome-time'
import type { ServiceCtx } from '@/lib/service-ctx'
import { requirePermission } from '@/features/members/permissions'
import { recordAudit } from '@/features/audit/record'
import { recordTimeline } from '@/features/timeline/service'
import { fetchLogo } from './logo'
import { quoteTotals, toBasisPoints, toMilli, VAT_RATES, type QuoteTotals, type VatRate } from './totals'

// Quotes (plan tappa 7, Task 5). A draft has no number; the number is given when the quote is issued (sent by email
// or marked as given by hand), together with a frozen snapshot from which the PDF is always rebuilt.

export const MAX_LINES = 200

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: 'Bozza',
  sent: 'Inviato',
  accepted: 'Accettato',
  rejected: 'Rifiutato',
  expired: 'Scaduto',
  cancelled: 'Annullato',
  replaced: 'Sostituito',
}

export type QuoteLineData = {
  catalogItemId: string | null
  name: string
  description: string | null
  quantity: string
  unit: string | null
  unitPriceCents: number
  discountPercent: string
  vatRate: VatRate
  vatNote: string | null
}

export type QuoteSnapshot = {
  number: string
  version: number
  issuedOn: string
  validUntil: string | null
  title: string | null
  business: BusinessData & { name: string }
  logo: string | null
  color: string | null
  customer: { name: string | null; company: string | null; vatNumber: string | null; taxCode: string | null; address: string | null; email: string | null }
  lines: (QuoteLineData & { netCents: number })[]
  discountPercent: string
  totals: QuoteTotals
  notes: string | null
  terms: string | null
}

/** "2027-004" or "2027-004 v2". */
export const quoteNumber = (q: { year: number | null; number: number | null; version: number }) =>
  q.number === null ? null : `${q.year}-${String(q.number).padStart(3, '0')}${q.version > 1 ? ` v${q.version}` : ''}`

const customerName = sql<
  string | null
>`coalesce(nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), ''), ${contacts.email}, ${companies.name})`

export type QuoteListRow = {
  id: string
  number: string | null
  status: QuoteStatus
  title: string | null
  customer: string | null
  totalCents: number
  taxableCents: number
  sentAt: Date | null
  validUntil: string | null
  createdAt: Date
  dealId: string | null
}

export async function listQuotes(
  tx: Tx,
  accountId: string,
  f: { status?: QuoteStatus | null; dealId?: string; contactId?: string; companyId?: string } = {},
  limit = 200,
): Promise<QuoteListRow[]> {
  const parts: SQL[] = [eq(quotes.accountId, accountId), isNull(quotes.deletedAt)]
  if (f.status) parts.push(eq(quotes.status, f.status))
  if (f.dealId) parts.push(eq(quotes.dealId, f.dealId))
  if (f.contactId) parts.push(eq(quotes.contactId, f.contactId))
  if (f.companyId) parts.push(eq(quotes.companyId, f.companyId))
  const rows = await tx
    .select({
      id: quotes.id,
      year: quotes.year,
      num: quotes.number,
      version: quotes.version,
      status: quotes.status,
      title: quotes.title,
      customer: customerName,
      totalCents: quotes.totalCents,
      taxableCents: quotes.taxableCents,
      sentAt: quotes.sentAt,
      validUntil: quotes.validUntil,
      createdAt: quotes.createdAt,
      dealId: quotes.dealId,
    })
    .from(quotes)
    .leftJoin(contacts, eq(contacts.id, quotes.contactId))
    .leftJoin(companies, eq(companies.id, quotes.companyId))
    .where(and(...parts))
    .orderBy(desc(quotes.createdAt))
    .limit(limit)
  return rows.map(({ year, num, version, ...r }) => ({ ...r, number: quoteNumber({ year, number: num, version }) }))
}

export type QuoteDetail = QuoteListRow & {
  version: number
  contactId: string | null
  companyId: string | null
  notes: string | null
  terms: string | null
  discountPercent: string
  snapshot: QuoteSnapshot | null
  previousId: string | null
  dealTitle: string | null
  customerEmail: string | null
  lines: (QuoteLineData & { id: string })[]
}

export async function getQuote(tx: Tx, accountId: string, id: string): Promise<QuoteDetail | null> {
  const [q] = await tx
    .select({
      id: quotes.id,
      year: quotes.year,
      num: quotes.number,
      version: quotes.version,
      status: quotes.status,
      title: quotes.title,
      customer: customerName,
      customerEmail: sql<string | null>`coalesce(${contacts.email}, ${companies.email})`,
      totalCents: quotes.totalCents,
      taxableCents: quotes.taxableCents,
      sentAt: quotes.sentAt,
      validUntil: quotes.validUntil,
      createdAt: quotes.createdAt,
      dealId: quotes.dealId,
      dealTitle: deals.title,
      contactId: quotes.contactId,
      companyId: quotes.companyId,
      notes: quotes.notes,
      terms: quotes.terms,
      discountPercent: quotes.discountPercent,
      snapshot: quotes.snapshot,
      previousId: quotes.previousId,
    })
    .from(quotes)
    .leftJoin(contacts, eq(contacts.id, quotes.contactId))
    .leftJoin(companies, eq(companies.id, quotes.companyId))
    .leftJoin(deals, eq(deals.id, quotes.dealId))
    .where(and(eq(quotes.accountId, accountId), eq(quotes.id, id), isNull(quotes.deletedAt)))
  if (!q) return null
  const lines = await tx
    .select({
      id: quoteLines.id,
      catalogItemId: quoteLines.catalogItemId,
      name: quoteLines.name,
      description: quoteLines.description,
      quantity: quoteLines.quantity,
      unit: quoteLines.unit,
      unitPriceCents: quoteLines.unitPriceCents,
      discountPercent: quoteLines.discountPercent,
      vatRate: quoteLines.vatRate,
      vatNote: quoteLines.vatNote,
    })
    .from(quoteLines)
    .where(eq(quoteLines.quoteId, id))
    .orderBy(asc(quoteLines.position))
  const { year, num, ...rest } = q
  return {
    ...rest,
    number: quoteNumber({ year, number: num, version: q.version }),
    snapshot: q.snapshot as QuoteSnapshot | null,
    lines: lines.map(l => ({ ...l, quantity: trimNum(l.quantity), discountPercent: trimNum(l.discountPercent) })),
    discountPercent: trimNum(q.discountPercent),
  }
}

/** "1.500" → "1,5"; "10.00" → "10". */
const trimNum = (v: string) => (v.includes('.') ? v.replace(/\.?0+$/, '') : v).replace('.', ',') || '0'

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** A new draft, for a deal, a person or a company: validity and conditions from the settings. */
export async function createQuoteFor(
  ctx: ServiceCtx,
  link: { dealId?: string | null; contactId?: string | null; companyId?: string | null },
): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'sales', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    let { contactId = null, companyId = null } = link
    let title: string | null = null
    if (link.dealId) {
      const [d] = await tx
        .select({ title: deals.title, contactId: deals.contactId, companyId: deals.companyId })
        .from(deals)
        .where(and(eq(deals.accountId, ctx.accountId), eq(deals.id, link.dealId), isNull(deals.deletedAt)))
      if (!d) return fail('Trattativa non trovata', 'not_found')
      contactId = d.contactId
      companyId = d.companyId
      title = d.title
    }
    if (contactId) {
      const r = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.accountId, ctx.accountId), eq(contacts.id, contactId)))
      if (!r.length) return fail('Persona non trovata', 'not_found')
    }
    if (companyId) {
      const r = await tx
        .select({ id: companies.id })
        .from(companies)
        .where(and(eq(companies.accountId, ctx.accountId), eq(companies.id, companyId)))
      if (!r.length) return fail('Azienda non trovata', 'not_found')
    }
    const [acc] = await tx.select({ business: accounts.business }).from(accounts).where(eq(accounts.id, ctx.accountId))
    const days = acc?.business.quoteValidityDays ?? 30
    const [q] = await tx
      .insert(quotes)
      .values({
        accountId: ctx.accountId,
        dealId: link.dealId ?? null,
        contactId,
        companyId,
        title,
        validUntil: addDays(romeDay(new Date()), days),
        terms: acc?.business.quoteTerms ?? null,
        createdBy: ctx.userId,
      })
      .returning({ id: quotes.id })
    return ok({ id: q.id })
  })
}

const quantity = z
  .union([z.string(), z.number()])
  .transform(v => String(v).trim())
  .refine(v => {
    try {
      return toMilli(v) > BigInt(0) && toMilli(v) <= BigInt(1_000_000_000)
    } catch {
      return false
    }
  }, 'Controlla le quantità: un numero maggiore di zero, al massimo 3 decimali (per esempio 1,5)')
const percent = z
  .union([z.string(), z.number()])
  .transform(v => String(v).trim() || '0')
  .refine(v => {
    try {
      toBasisPoints(v)
      return true
    } catch {
      return false
    }
  }, 'Controlla gli sconti: da 0 a 100, al massimo 2 decimali')

export const quoteLineInput = z.object({
  catalogItemId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1, 'Ogni riga ha bisogno di una descrizione').max(200),
  description: z
    .string()
    .trim()
    .max(1000)
    .nullish()
    .transform(v => v || null),
  quantity,
  unit: z
    .string()
    .trim()
    .max(30)
    .nullish()
    .transform(v => v || null),
  unitPriceCents: z.number().int().min(0, 'Il prezzo non può essere negativo').max(1_000_000_000),
  discountPercent: percent.optional().default('0'),
  vatRate: z.union(VAT_RATES.map(r => z.literal(r)) as [z.ZodLiteral<22>, z.ZodLiteral<10>, z.ZodLiteral<5>, z.ZodLiteral<4>, z.ZodLiteral<0>]),
  vatNote: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform(v => v || null),
})

export const quoteInput = z.object({
  title: z
    .string()
    .trim()
    .max(160)
    .nullish()
    .transform(v => v || null),
  validUntil: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish()
    .transform(v => v || null),
  notes: z
    .string()
    .trim()
    .max(4000)
    .nullish()
    .transform(v => v || null),
  terms: z
    .string()
    .trim()
    .max(4000)
    .nullish()
    .transform(v => v || null),
  discountPercent: percent.optional().default('0'),
  lines: z.array(quoteLineInput).max(MAX_LINES, `Un preventivo ha al massimo ${MAX_LINES} righe`),
})
export type QuoteInput = z.input<typeof quoteInput>

const dbNum = (v: string) => v.replace(',', '.')

/** Saves a draft: the lines are replaced, the totals recomputed. A quote with a number cannot change. */
export async function saveQuoteFor(ctx: ServiceCtx, id: string, input: QuoteInput): Promise<ActionResult<{ totals: QuoteTotals }>> {
  const denied = requirePermission(ctx, 'sales', 'edit')
  if (denied) return denied
  const parsed = quoteInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Preventivo non valido', 'invalid')
  const v = parsed.data
  if (v.lines.some(l => l.vatRate === 0 && !l.vatNote)) return fail('Per le righe con IVA 0 scrivi la dicitura dell’esenzione', 'invalid')
  const totals = quoteTotals(v.lines, v.discountPercent)
  return withUserDb(ctx.userId, async tx => {
    const [q] = await tx
      .select({ status: quotes.status })
      .from(quotes)
      .where(and(eq(quotes.accountId, ctx.accountId), eq(quotes.id, id), isNull(quotes.deletedAt)))
      .for('update')
    if (!q) return fail('Preventivo non trovato', 'not_found')
    if (q.status !== 'draft') return fail('Un preventivo inviato non si cambia: fai una nuova versione', 'conflict')
    await tx
      .update(quotes)
      .set({
        // A field left out of the input keeps its value (the editor always sends them all).
        ...(input.title !== undefined && { title: v.title }),
        ...(input.validUntil !== undefined && { validUntil: v.validUntil }),
        ...(input.notes !== undefined && { notes: v.notes }),
        ...(input.terms !== undefined && { terms: v.terms }),
        discountPercent: dbNum(v.discountPercent),
        taxableCents: totals.taxableCents,
        totalCents: totals.totalCents,
      })
      .where(eq(quotes.id, id))
    await tx.delete(quoteLines).where(eq(quoteLines.quoteId, id))
    if (v.lines.length)
      await tx.insert(quoteLines).values(
        v.lines.map((l, i) => ({
          accountId: ctx.accountId,
          quoteId: id,
          position: i,
          catalogItemId: l.catalogItemId ?? null,
          name: l.name,
          description: l.description,
          quantity: dbNum(l.quantity),
          unit: l.unit,
          unitPriceCents: l.unitPriceCents,
          discountPercent: dbNum(l.discountPercent),
          vatRate: l.vatRate,
          vatNote: l.vatRate === 0 ? l.vatNote : null,
        })),
      )
    return ok({ totals })
  })
}

function addressText(a: { street?: string | null; zip?: string | null; city?: string | null; province?: string | null } | null | undefined) {
  if (!a) return null
  const place = [a.zip, a.city, a.province ? `(${a.province})` : null].filter(Boolean).join(' ')
  return [a.street, place].filter(Boolean).join(', ') || null
}

/** What the PDF shows: the data of the business, of the customer and the lines, as they are now. */
async function buildSnapshot(tx: Tx, accountId: string, q: QuoteDetail, label: string, to: string | null): Promise<QuoteSnapshot> {
  const [acc] = await tx.select({ name: accounts.name, business: accounts.business }).from(accounts).where(eq(accounts.id, accountId))
  const [brand] = await tx
    .select({ logoUrl: emailSettings.logoUrl, color: emailSettings.primaryColor })
    .from(emailSettings)
    .where(eq(emailSettings.accountId, accountId))
  const [person] = q.contactId
    ? await tx
        .select({ first: contacts.firstName, last: contacts.lastName, email: contacts.email, address: contacts.address })
        .from(contacts)
        .where(eq(contacts.id, q.contactId))
    : []
  const [company] = q.companyId
    ? await tx
        .select({ name: companies.name, vat: companies.vatNumber, tax: companies.taxCode, email: companies.email, address: companies.address })
        .from(companies)
        .where(eq(companies.id, q.companyId))
    : []
  const totals = quoteTotals(q.lines, q.discountPercent)
  const snapshot: QuoteSnapshot = {
    number: label,
    version: q.version,
    issuedOn: romeDay(new Date()),
    validUntil: q.validUntil,
    title: q.title,
    business: { ...acc.business, name: acc.name },
    logo: await fetchLogo(brand?.logoUrl ?? null),
    color: brand?.color ?? null,
    customer: {
      name: person ? [person.first, person.last].filter(Boolean).join(' ') || null : null,
      company: company?.name ?? null,
      vatNumber: company?.vat ?? null,
      taxCode: company?.tax ?? null,
      address: addressText(company?.address ?? person?.address),
      email: to ?? person?.email ?? company?.email ?? null,
    },
    lines: q.lines.map((l, i) => ({
      catalogItemId: l.catalogItemId,
      name: l.name,
      description: l.description,
      quantity: l.quantity,
      unit: l.unit,
      unitPriceCents: l.unitPriceCents,
      discountPercent: l.discountPercent,
      vatRate: l.vatRate,
      vatNote: l.vatNote,
      netCents: totals.lines[i].netCents,
    })),
    discountPercent: q.discountPercent,
    totals,
    notes: q.notes,
    terms: q.terms,
  }
  return snapshot
}

/** The PDF of a draft: today's data, with "BOZZA" instead of the number. */
export async function draftSnapshot(tx: Tx, accountId: string, q: QuoteDetail): Promise<QuoteSnapshot> {
  return buildSnapshot(tx, accountId, q, 'BOZZA', null)
}

/**
 * Gives the quote its number (or, for a new version, the number of the quote it corrects) and freezes the snapshot.
 * The counter row is locked, so two quotes issued at the same moment never get the same number.
 */
export async function issueQuoteTx(
  tx: Tx,
  ctx: ServiceCtx,
  id: string,
  how: { to?: string | null },
): Promise<ActionResult<{ number: string; snapshot: QuoteSnapshot }>> {
  const q = await getQuote(tx, ctx.accountId, id)
  if (!q) return fail('Preventivo non trovato', 'not_found')
  if (q.status !== 'draft') return fail('Questo preventivo è già stato inviato', 'conflict')
  if (q.lines.length === 0) return fail('Aggiungi almeno una riga prima di inviare il preventivo', 'invalid')
  if (!q.contactId && !q.companyId) return fail('Scegli il cliente del preventivo', 'invalid')

  let year: number
  let number: number
  if (q.previousId) {
    const [prev] = await tx.select({ year: quotes.year, number: quotes.number }).from(quotes).where(eq(quotes.id, q.previousId))
    year = prev.year!
    number = prev.number!
    await tx
      .update(quotes)
      .set({ status: 'replaced' })
      .where(and(eq(quotes.id, q.previousId), inArray(quotes.status, ['sent', 'expired', 'rejected'])))
  } else {
    year = Number(romeDay(new Date()).slice(0, 4))
    await tx.insert(quoteCounters).values({ accountId: ctx.accountId, year, lastNumber: 0 }).onConflictDoNothing()
    const [c] = await tx
      .update(quoteCounters)
      .set({ lastNumber: sql`${quoteCounters.lastNumber} + 1` })
      .where(and(eq(quoteCounters.accountId, ctx.accountId), eq(quoteCounters.year, year)))
      .returning({ n: quoteCounters.lastNumber })
    number = c.n
  }

  const label = quoteNumber({ year, number, version: q.version })!
  const snapshot = await buildSnapshot(tx, ctx.accountId, q, label, how.to ?? null)
  const totals = snapshot.totals
  await tx
    .update(quotes)
    .set({ year, number, status: 'sent', sentAt: new Date(), snapshot, taxableCents: totals.taxableCents, totalCents: totals.totalCents })
    .where(eq(quotes.id, id))
  await tellQuote(tx, ctx, q, { op: 'sent', number: label, to: how.to ?? null, total: formatEuro(totals.totalCents) })
  await recordAudit(tx, {
    accountId: ctx.accountId,
    actorUserId: ctx.userId,
    action: 'quote_sent',
    entityType: 'quote',
    entityId: id,
    details: { number: label, to: how.to ?? null },
  })
  return ok({ number: label, snapshot })
}

export async function tellQuote(
  tx: Tx,
  ctx: ServiceCtx,
  q: { id: string; dealId: string | null; contactId: string | null; companyId: string | null },
  data: Record<string, unknown>,
) {
  const targets: { entityType: 'deal' | 'contact' | 'company'; entityId: string }[] = []
  if (q.dealId) targets.push({ entityType: 'deal', entityId: q.dealId })
  if (q.contactId) targets.push({ entityType: 'contact', entityId: q.contactId })
  if (q.companyId) targets.push({ entityType: 'company', entityId: q.companyId })
  for (const t of targets)
    await recordTimeline(tx, { accountId: ctx.accountId, ...t, kind: 'quote', actorUserId: ctx.userId, data: { ...data, quoteId: q.id } })
}

/** "Consegnato a mano": the quote gets its number without an email (given in person, by WhatsApp…). */
export async function markQuoteGivenFor(ctx: ServiceCtx, id: string): Promise<ActionResult<{ number: string }>> {
  const denied = requirePermission(ctx, 'sales', 'send')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const r = await issueQuoteTx(tx, ctx, id, {})
    return r.ok ? ok({ number: r.data.number }) : r
  })
}

/** The customer said yes or no. Returns the deal, so the page can offer to move it to "won". */
export async function answerQuoteFor(ctx: ServiceCtx, id: string, answer: 'accepted' | 'rejected'): Promise<ActionResult<{ dealId: string | null }>> {
  const denied = requirePermission(ctx, 'sales', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const q = await getQuote(tx, ctx.accountId, id)
    if (!q) return fail('Preventivo non trovato', 'not_found')
    if (!['sent', 'expired', 'accepted', 'rejected'].includes(q.status)) return fail('Si risponde solo a un preventivo inviato', 'conflict')
    await tx.update(quotes).set({ status: answer, answeredAt: new Date() }).where(eq(quotes.id, id))
    await tellQuote(tx, ctx, q, { op: answer, number: q.number })
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'quote_answered',
      entityType: 'quote',
      entityId: id,
      details: { answer },
    })
    return ok({ dealId: q.dealId })
  })
}

/** A new version of an issued quote: a draft with the same lines; it keeps the number when issued. */
export async function newVersionFor(ctx: ServiceCtx, id: string): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'sales', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const q = await getQuote(tx, ctx.accountId, id)
    if (!q) return fail('Preventivo non trovato', 'not_found')
    if (q.status === 'draft' || q.status === 'replaced' || q.status === 'cancelled')
      return fail('Di questo preventivo non si fa una nuova versione', 'conflict')
    const [n] = await tx
      .insert(quotes)
      .values({
        accountId: ctx.accountId,
        dealId: q.dealId,
        contactId: q.contactId,
        companyId: q.companyId,
        version: q.version + 1,
        previousId: q.id,
        title: q.title,
        validUntil: q.validUntil,
        notes: q.notes,
        terms: q.terms,
        discountPercent: dbNum(q.discountPercent),
        taxableCents: q.taxableCents,
        totalCents: q.totalCents,
        createdBy: ctx.userId,
      })
      .returning({ id: quotes.id })
    if (q.lines.length)
      await tx.insert(quoteLines).values(
        q.lines.map((l, i) => ({
          accountId: ctx.accountId,
          quoteId: n.id,
          position: i,
          catalogItemId: l.catalogItemId,
          name: l.name,
          description: l.description,
          quantity: dbNum(l.quantity),
          unit: l.unit,
          unitPriceCents: l.unitPriceCents,
          discountPercent: dbNum(l.discountPercent),
          vatRate: l.vatRate,
          vatNote: l.vatNote,
        })),
      )
    return ok({ id: n.id })
  })
}

/** A draft is deleted (sales.delete); an issued quote is cancelled and keeps its number. */
export async function cancelQuoteFor(ctx: ServiceCtx, id: string): Promise<ActionResult<{ deleted: boolean }>> {
  return withUserDb(ctx.userId, async tx => {
    const q = await getQuote(tx, ctx.accountId, id)
    if (!q) return fail('Preventivo non trovato', 'not_found')
    if (q.status === 'draft') {
      const denied = requirePermission(ctx, 'sales', 'delete')
      if (denied) return denied
      await tx.update(quotes).set({ deletedAt: new Date() }).where(eq(quotes.id, id))
      return ok({ deleted: true })
    }
    const denied = requirePermission(ctx, 'sales', 'edit')
    if (denied) return denied
    if (q.status === 'cancelled' || q.status === 'replaced') return ok({ deleted: false })
    await tx.update(quotes).set({ status: 'cancelled' }).where(eq(quotes.id, id))
    await tellQuote(tx, ctx, q, { op: 'cancelled', number: q.number })
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'quote_cancelled',
      entityType: 'quote',
      entityId: id,
      details: { number: q.number },
    })
    return ok({ deleted: false })
  })
}

/** Sent quotes past their validity become "expired" (worker, once a day; the day is Rome's). */
export async function expireQuotesTx(tx: Tx, accountId: string, now = new Date()): Promise<number> {
  const today = romeDay(now)
  const rows = await tx
    .update(quotes)
    .set({ status: 'expired' })
    .where(and(eq(quotes.accountId, accountId), eq(quotes.status, 'sent'), sql`${quotes.validUntil} < ${today}::date`, isNull(quotes.deletedAt)))
    .returning({
      id: quotes.id,
      dealId: quotes.dealId,
      contactId: quotes.contactId,
      companyId: quotes.companyId,
      year: quotes.year,
      number: quotes.number,
      version: quotes.version,
    })
  for (const q of rows) {
    const number = quoteNumber(q)
    const targets = [
      q.dealId && { entityType: 'deal' as const, entityId: q.dealId },
      q.contactId && { entityType: 'contact' as const, entityId: q.contactId },
      q.companyId && { entityType: 'company' as const, entityId: q.companyId },
    ].filter(t => !!t)
    for (const t of targets) await recordTimeline(tx, { accountId, ...t, kind: 'quote', actorUserId: null, data: { op: 'expired', number, quoteId: q.id } })
  }
  return rows.length
}
