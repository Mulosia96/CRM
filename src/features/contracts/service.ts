import 'server-only'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { and, asc, desc, eq, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/admin'
import { withUserDb, type Tx } from '@/db/client'
import {
  companies,
  contacts,
  contractEvents,
  contractFiles,
  contracts,
  deals,
  memberships,
  quotes,
  type ContractEventKind,
  type ContractFrequency,
  type ContractStatus,
} from '@/db/schema'
import { planOf } from '@/features/billing/limits'
import { accountWritable } from '@/features/billing/writable'
import { requirePermission } from '@/features/members/permissions'
import { recordTimeline } from '@/features/timeline/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { romeDay } from '@/lib/rome-time'
import type { ServiceCtx } from '@/lib/service-ctx'
import { addDays, annualCents, CONTRACT_KINDS, contractState, longDay, noticeDeadline, renewedDates, totalCents, type ContractState } from './dates'

// Contratti (tappa 14): the service of the pages. Same permissions as the deals (choice 2B); the files are private.

const DAY = /^\d{4}-\d{2}-\d{2}$/
const day = z.string().regex(DAY, 'Data non valida')
const uuid = z.string().uuid()

export const contractInput = z
  .object({
    title: z.string().trim().min(1, 'Dai un titolo al contratto').max(160),
    kind: z.string().trim().min(1, 'Scegli il tipo').max(40),
    contactId: uuid.nullable().optional(),
    companyId: uuid.nullable().optional(),
    valueCents: z.number().int().min(0).max(2_000_000_000),
    frequency: z.enum(['once', 'month', 'year']),
    signedOn: day.nullable().optional(),
    startsOn: day,
    endsOn: day.nullable().optional(),
    tacitRenewal: z.boolean().default(false),
    renewalMonths: z.number().int().min(1).max(120).nullable().optional(),
    noticeDays: z.number().int().min(0).max(365).default(0),
    alertDays: z.array(z.number().int().min(1).max(365)).max(4).default([60, 30]),
    noticeAlertDays: z.number().int().min(0).max(180).nullable().default(15),
    ownerUserId: uuid.nullable().optional(),
    status: z.enum(['draft', 'active']).default('active'),
    dealId: uuid.nullable().optional(),
    quoteId: uuid.nullable().optional(),
    notes: z.string().max(4000).nullable().optional(),
  })
  .superRefine((v, c) => {
    if (v.endsOn && v.endsOn < v.startsOn) c.addIssue({ code: 'custom', message: 'La fine viene prima dell’inizio' })
    if (v.status === 'active' && !v.contactId && !v.companyId) c.addIssue({ code: 'custom', message: 'Scegli il cliente: una persona o un’azienda' })
    if (v.tacitRenewal && !v.endsOn) c.addIssue({ code: 'custom', message: 'Il rinnovo tacito serve una data di fine' })
  })
export type ContractInput = z.input<typeof contractInput>

export type ContractRow = {
  id: string
  title: string
  kind: string
  customer: string | null
  contactId: string | null
  companyId: string | null
  valueCents: number
  frequency: ContractFrequency
  annualCents: number | null
  startsOn: string
  endsOn: string | null
  noticeDeadline: string | null
  tacitRenewal: boolean
  ownerUserId: string | null
  status: ContractStatus
  state: ContractState
  renewals: number
}

export type ContractFilters = { state?: ContractState | null; kind?: string | null; ownerUserId?: string | null; within?: number | null; q?: string | null }

const customer = sql<string | null>`coalesce(${companies.name}, nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), ''), ${contacts.email})`

const columns = {
  id: contracts.id,
  title: contracts.title,
  kind: contracts.kind,
  customer,
  contactId: contracts.contactId,
  companyId: contracts.companyId,
  valueCents: contracts.valueCents,
  frequency: contracts.frequency,
  startsOn: contracts.startsOn,
  endsOn: contracts.endsOn,
  tacitRenewal: contracts.tacitRenewal,
  renewalMonths: contracts.renewalMonths,
  noticeDays: contracts.noticeDays,
  alertDays: contracts.alertDays,
  noticeAlertDays: contracts.noticeAlertDays,
  ownerUserId: contracts.ownerUserId,
  status: contracts.status,
  renewals: contracts.renewals,
}

type Raw = Awaited<ReturnType<typeof selectContracts>>[number]
const toRow = (r: Raw, today: string): ContractRow => ({
  id: r.id,
  title: r.title,
  kind: r.kind,
  customer: r.customer,
  contactId: r.contactId,
  companyId: r.companyId,
  valueCents: r.valueCents,
  frequency: r.frequency,
  annualCents: annualCents(r),
  startsOn: r.startsOn,
  endsOn: r.endsOn,
  noticeDeadline: noticeDeadline(r),
  tacitRenewal: r.tacitRenewal,
  ownerUserId: r.ownerUserId,
  status: r.status,
  state: contractState(r, today),
  renewals: r.renewals,
})

function selectContracts(tx: Tx, where: SQL) {
  return tx
    .select(columns)
    .from(contracts)
    .leftJoin(contacts, and(eq(contacts.id, contracts.contactId), eq(contacts.accountId, contracts.accountId)))
    .leftJoin(companies, and(eq(companies.id, contracts.companyId), eq(companies.accountId, contracts.accountId)))
    .where(where)
    .orderBy(sql`${contracts.endsOn} asc nulls last`, asc(contracts.title))
}

/** The list of /contratti: the states that depend on the dates are filtered after reading (at most a few thousand). */
export async function listContracts(tx: Tx, accountId: string, f: ContractFilters = {}, now = new Date()): Promise<ContractRow[]> {
  const today = romeDay(now)
  const where: SQL[] = [eq(contracts.accountId, accountId)]
  if (f.kind) where.push(eq(contracts.kind, f.kind))
  if (f.ownerUserId) where.push(eq(contracts.ownerUserId, f.ownerUserId))
  if (f.q?.trim()) {
    const like = `%${f.q.trim().replace(/[%_\\]/g, m => `\\${m}`)}%`
    where.push(sql`(${contracts.title} ilike ${like} or ${customer} ilike ${like})`)
  }
  if (f.within) where.push(sql`${contracts.status} = 'active' and ${contracts.endsOn} between ${today}::date and ${addDays(today, f.within)}::date`)
  const rows = (await selectContracts(tx, and(...where)!)).map(r => toRow(r, today))
  return f.state ? rows.filter(r => r.state === f.state) : rows
}

export type ContractTotals = { activeAnnualCents: number; activeCount: number; endingIn90: number; tacit: number }

export function totalsOf(rows: ContractRow[], now = new Date()): ContractTotals {
  const today = romeDay(now)
  const live = rows.filter(r => r.state === 'active' || r.state === 'expiring' || r.state === 'to_renew')
  return {
    activeAnnualCents: live.reduce((a, r) => a + (r.annualCents ?? 0), 0),
    activeCount: live.length,
    endingIn90: live.filter(r => r.endsOn && r.endsOn >= today && r.endsOn <= addDays(today, 90)).length,
    tacit: live.filter(r => r.tacitRenewal).length,
  }
}

/** The contracts of a person, a company or a deal, for their page. */
export async function contractsOf(tx: Tx, accountId: string, of: { contactId?: string; companyId?: string; dealId?: string }, now = new Date()): Promise<ContractRow[]> {
  const where = of.contactId ? eq(contracts.contactId, of.contactId) : of.companyId ? eq(contracts.companyId, of.companyId) : eq(contracts.dealId, of.dealId!)
  return (await selectContracts(tx, and(eq(contracts.accountId, accountId), where)!)).map(r => toRow(r, romeDay(now)))
}

export type ContractFull = ContractRow & {
  signedOn: string | null
  renewalMonths: number | null
  noticeDays: number
  alertDays: number[]
  noticeAlertDays: number | null
  totalCents: number | null
  cancelledOn: string | null
  cancelReason: string | null
  notes: string | null
  deal: { id: string; title: string } | null
  quote: { id: string; number: string } | null
  files: { id: string; name: string; size: number; contentType: string; createdAt: Date }[]
  events: { id: string; kind: ContractEventKind; data: Record<string, unknown>; createdAt: Date }[]
}

export async function getContract(tx: Tx, accountId: string, id: string, now = new Date()): Promise<ContractFull | null> {
  if (!uuid.safeParse(id).success) return null
  const [c] = await tx
    .select({
      ...columns,
      signedOn: contracts.signedOn,
      cancelledOn: contracts.cancelledOn,
      cancelReason: contracts.cancelReason,
      notes: contracts.notes,
      dealId: contracts.dealId,
      quoteId: contracts.quoteId,
    })
    .from(contracts)
    .leftJoin(contacts, and(eq(contacts.id, contracts.contactId), eq(contacts.accountId, contracts.accountId)))
    .leftJoin(companies, and(eq(companies.id, contracts.companyId), eq(companies.accountId, contracts.accountId)))
    .where(and(eq(contracts.accountId, accountId), eq(contracts.id, id)))
  if (!c) return null
  const [deal] = c.dealId
    ? await tx
        .select({ id: deals.id, title: deals.title })
        .from(deals)
        .where(and(eq(deals.accountId, accountId), eq(deals.id, c.dealId)))
    : []
  const [quote] = c.quoteId
    ? await tx
        .select({ id: quotes.id, year: quotes.year, number: quotes.number, version: quotes.version })
        .from(quotes)
        .where(and(eq(quotes.accountId, accountId), eq(quotes.id, c.quoteId)))
    : []
  const files = await tx
    .select({ id: contractFiles.id, name: contractFiles.name, size: contractFiles.size, contentType: contractFiles.contentType, createdAt: contractFiles.createdAt })
    .from(contractFiles)
    .where(and(eq(contractFiles.accountId, accountId), eq(contractFiles.contractId, id)))
    .orderBy(asc(contractFiles.createdAt))
  const events = await tx
    .select({ id: contractEvents.id, kind: contractEvents.kind, data: contractEvents.data, createdAt: contractEvents.createdAt })
    .from(contractEvents)
    .where(and(eq(contractEvents.accountId, accountId), eq(contractEvents.contractId, id)))
    .orderBy(desc(contractEvents.createdAt))
    .limit(100)
  return {
    ...toRow(c, romeDay(now)),
    signedOn: c.signedOn,
    renewalMonths: c.renewalMonths,
    noticeDays: c.noticeDays,
    alertDays: c.alertDays,
    noticeAlertDays: c.noticeAlertDays,
    totalCents: totalCents(c),
    cancelledOn: c.cancelledOn,
    cancelReason: c.cancelReason,
    notes: c.notes,
    deal: deal ?? null,
    quote: quote ? { id: quote.id, number: `${quote.year}-${String(quote.number).padStart(3, '0')}${quote.version > 1 ? ` v${quote.version}` : ''}` } : null,
    files,
    events,
  }
}

/** The types to choose from: the ready ones and those the business already wrote. */
export async function contractKinds(tx: Tx, accountId: string): Promise<string[]> {
  const used = await tx.selectDistinct({ kind: contracts.kind }).from(contracts).where(eq(contracts.accountId, accountId))
  return [...new Set([...CONTRACT_KINDS, ...used.map(u => u.kind)])]
}

// --- Writing -----------------------------------------------------------------------------------------------------

async function checkLinks(tx: Tx, accountId: string, v: z.output<typeof contractInput>): Promise<string | null> {
  const one = async (q: Promise<unknown[]>, message: string) => ((await q).length === 0 ? message : null)
  if (v.contactId) {
    const bad = await one(
      tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.accountId, accountId), eq(contacts.id, v.contactId))),
      'Persona non trovata',
    )
    if (bad) return bad
  }
  if (v.companyId) {
    const bad = await one(
      tx
        .select({ id: companies.id })
        .from(companies)
        .where(and(eq(companies.accountId, accountId), eq(companies.id, v.companyId))),
      'Azienda non trovata',
    )
    if (bad) return bad
  }
  if (v.ownerUserId) {
    const bad = await one(
      tx
        .select({ id: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.accountId, accountId), eq(memberships.userId, v.ownerUserId))),
      'Il responsabile non fa parte dell’attività',
    )
    if (bad) return bad
  }
  if (v.dealId) {
    const bad = await one(
      tx
        .select({ id: deals.id })
        .from(deals)
        .where(and(eq(deals.accountId, accountId), eq(deals.id, v.dealId))),
      'Trattativa non trovata',
    )
    if (bad) return bad
  }
  if (v.quoteId) {
    const bad = await one(
      tx
        .select({ id: quotes.id })
        .from(quotes)
        .where(and(eq(quotes.accountId, accountId), eq(quotes.id, v.quoteId))),
      'Preventivo non trovato',
    )
    if (bad) return bad
  }
  return null
}

/** Choice 8C: the plan may keep a number of contracts active at the same time (Base 10). */
export async function contractRoom(accountId: string, adding = 1, except?: string): Promise<ActionResult<null>> {
  const plan = await planOf(accountId)
  const limit = plan?.limits.contracts ?? null
  if (limit === null || limit === undefined) return ok(null)
  const [{ n }] = await adminDb
    .select({ n: sql<number>`count(*)::int` })
    .from(contracts)
    .where(and(eq(contracts.accountId, accountId), eq(contracts.status, 'active'), except ? sql`${contracts.id} <> ${except}` : undefined))
  if (n + adding <= limit) return ok(null)
  const upgrade = plan?.planKey === 'base' ? 'passa al piano Pro, oppure segna come scaduto o disdetto un contratto finito' : 'scrivi all’assistenza'
  return fail(`Il piano ${plan?.planName ?? ''} tiene fino a ${limit} contratti attivi: per aggiungerne un altro ${upgrade}.`, 'limit_reached')
}

async function writable(ctx: ServiceCtx): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'sales', 'edit')
  if (denied) return denied
  if (!(await accountWritable(ctx.accountId))) return fail('Il CRM è in sola lettura: i contratti non si cambiano', 'forbidden')
  return ok(null)
}

async function tell(tx: Tx, ctx: ServiceCtx, c: { id: string; title: string; contactId: string | null; companyId: string | null }, data: Record<string, unknown>) {
  const targets: { entityType: 'contact' | 'company'; entityId: string }[] = []
  if (c.contactId) targets.push({ entityType: 'contact', entityId: c.contactId })
  if (c.companyId) targets.push({ entityType: 'company', entityId: c.companyId })
  for (const t of targets) await recordTimeline(tx, { accountId: ctx.accountId, ...t, kind: 'contract', actorUserId: ctx.userId, data: { ...data, title: c.title, contractId: c.id } })
}

async function history(tx: Tx, accountId: string, contractId: string, kind: ContractEventKind, userId: string | null, data: Record<string, unknown> = {}) {
  await tx.insert(contractEvents).values({ accountId, contractId, kind, userId, data })
}

export async function createContractFor(ctx: ServiceCtx, input: ContractInput): Promise<ActionResult<{ id: string }>> {
  const can = await writable(ctx)
  if (!can.ok) return can
  const parsed = contractInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Contratto non valido', 'invalid')
  const v = parsed.data
  if (v.status === 'active') {
    const room = await contractRoom(ctx.accountId)
    if (!room.ok) return room
  }
  return withUserDb(ctx.userId, async tx => {
    const bad = await checkLinks(tx, ctx.accountId, v)
    if (bad) return fail(bad, 'invalid')
    const [c] = await tx
      .insert(contracts)
      .values({
        accountId: ctx.accountId,
        ...v,
        alertDays: [...new Set(v.alertDays)].sort((a, b) => b - a),
        ownerUserId: v.ownerUserId === undefined ? ctx.userId : v.ownerUserId,
        createdBy: ctx.userId,
      })
      .returning({ id: contracts.id, title: contracts.title, contactId: contracts.contactId, companyId: contracts.companyId })
    await history(tx, ctx.accountId, c.id, 'created', ctx.userId)
    await tell(tx, ctx, c, { op: 'created' })
    return ok({ id: c.id })
  })
}

export async function updateContractFor(ctx: ServiceCtx, id: string, input: ContractInput): Promise<ActionResult<null>> {
  const can = await writable(ctx)
  if (!can.ok) return can
  const parsed = contractInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Contratto non valido', 'invalid')
  const v = parsed.data
  const old = await withUserDb(ctx.userId, tx => getContract(tx, ctx.accountId, id))
  if (!old) return fail('Contratto non trovato', 'not_found')
  // A draft that becomes active needs room; an active, expired or cancelled one keeps its status.
  const status: ContractStatus = old.status === 'draft' ? v.status : old.status
  if (old.status === 'draft' && status === 'active') {
    const room = await contractRoom(ctx.accountId, 1, id)
    if (!room.ok) return room
  }
  return withUserDb(ctx.userId, async tx => {
    const bad = await checkLinks(tx, ctx.accountId, v)
    if (bad) return fail(bad, 'invalid')
    // An active contract whose end moves to the future is active again (for example after a correction).
    const reopened = old.status === 'expired' && v.endsOn && v.endsOn >= romeDay(new Date())
    await tx
      .update(contracts)
      .set({
        ...v,
        status: reopened ? 'active' : status,
        alertDays: [...new Set(v.alertDays)].sort((a, b) => b - a),
        ownerUserId: v.ownerUserId ?? null,
        updatedAt: new Date(),
      })
      .where(and(eq(contracts.accountId, ctx.accountId), eq(contracts.id, id)))
    if (old.status === 'draft' && status === 'active') await history(tx, ctx.accountId, id, 'activated', ctx.userId)
    if (reopened) await history(tx, ctx.accountId, id, 'reopened', ctx.userId, { endsOn: v.endsOn })
    return ok(null)
  })
}

/** "Rinnova" (choice 4B): one more period, kept in the history and in the timeline of the customer. */
export async function renewContractFor(ctx: ServiceCtx, id: string): Promise<ActionResult<{ endsOn: string }>> {
  const can = await writable(ctx)
  if (!can.ok) return can
  const c = await withUserDb(ctx.userId, tx => getContract(tx, ctx.accountId, id))
  if (!c) return fail('Contratto non trovato', 'not_found')
  if (c.status === 'draft') return fail('Un contratto in bozza non si rinnova: rendilo attivo', 'invalid')
  const next = renewedDates(c)
  if (!next) return fail('Il contratto non ha una data di fine: non c’è niente da rinnovare', 'invalid')
  if (c.status !== 'active') {
    const room = await contractRoom(ctx.accountId, 1, id)
    if (!room.ok) return room
  }
  return withUserDb(ctx.userId, async tx => {
    await tx
      .update(contracts)
      .set({ ...next, status: 'active', cancelledOn: null, cancelReason: null, renewals: sql`${contracts.renewals} + 1`, updatedAt: new Date() })
      .where(and(eq(contracts.accountId, ctx.accountId), eq(contracts.id, id)))
    await history(tx, ctx.accountId, id, 'renewed', ctx.userId, { from: c.endsOn, endsOn: next.endsOn })
    await tell(tx, ctx, c, { op: 'renewed', endsOn: longDay(next.endsOn) })
    return ok({ endsOn: next.endsOn })
  })
}

const cancelInput = z.object({ on: day, reason: z.string().trim().max(500).nullable().optional() })

/** "Disdici": the contract stays until its end, then does not renew; no alerts any more. */
export async function cancelContractFor(ctx: ServiceCtx, id: string, input: z.input<typeof cancelInput>): Promise<ActionResult<null>> {
  const can = await writable(ctx)
  if (!can.ok) return can
  const parsed = cancelInput.safeParse(input)
  if (!parsed.success) return fail('Scrivi la data della disdetta', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const [c] = await tx
      .update(contracts)
      .set({ status: 'cancelled', cancelledOn: parsed.data.on, cancelReason: parsed.data.reason || null, updatedAt: new Date() })
      .where(and(eq(contracts.accountId, ctx.accountId), eq(contracts.id, id), eq(contracts.status, 'active')))
      .returning({ id: contracts.id, title: contracts.title, contactId: contracts.contactId, companyId: contracts.companyId })
    if (!c) return fail('Si disdice solo un contratto attivo', 'invalid')
    await history(tx, ctx.accountId, id, 'cancelled', ctx.userId, { on: parsed.data.on, reason: parsed.data.reason || null })
    await tell(tx, ctx, c, { op: 'cancelled' })
    return ok(null)
  })
}

/** "Annulla la disdetta": back to active, with room in the plan. */
export async function reopenContractFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const can = await writable(ctx)
  if (!can.ok) return can
  const room = await contractRoom(ctx.accountId, 1, id)
  if (!room.ok) return room
  return withUserDb(ctx.userId, async tx => {
    const r = await tx
      .update(contracts)
      .set({ status: 'active', cancelledOn: null, cancelReason: null, updatedAt: new Date() })
      .where(and(eq(contracts.accountId, ctx.accountId), eq(contracts.id, id), eq(contracts.status, 'cancelled')))
      .returning({ id: contracts.id })
    if (r.length === 0) return fail('Il contratto non è disdetto', 'invalid')
    await history(tx, ctx.accountId, id, 'reopened', ctx.userId)
    return ok(null)
  })
}

export async function deleteContractFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'sales', 'delete')
  if (denied) return denied
  const r = await withUserDb(ctx.userId, async tx => {
    const paths = await tx
      .select({ path: contractFiles.path })
      .from(contractFiles)
      .where(and(eq(contractFiles.accountId, ctx.accountId), eq(contractFiles.contractId, id)))
    const gone = await tx
      .delete(contracts)
      .where(and(eq(contracts.accountId, ctx.accountId), eq(contracts.id, id)))
      .returning({ id: contracts.id })
    return gone.length ? paths.map(p => p.path) : null
  })
  if (r === null) return fail('Contratto non trovato', 'not_found')
  if (r.length) await storage().remove(r)
  return ok(null)
}

// --- Files (choice 6A) -------------------------------------------------------------------------------------------

const BUCKET = 'contracts'
export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const MAX_FILES = 10
const FILE_TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

const storage = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from(BUCKET)

export async function addContractFileFor(ctx: ServiceCtx, contractId: string, file: File): Promise<ActionResult<{ id: string }>> {
  const can = await writable(ctx)
  if (!can.ok) return can
  const ext = FILE_TYPES[file.type]
  if (!ext) return fail('Carica un PDF o un’immagine (PNG, JPG, WEBP)', 'invalid')
  if (file.size === 0) return fail('Il file è vuoto', 'invalid')
  if (file.size > MAX_FILE_BYTES) return fail('Il file supera 10 MB: riducilo e riprova', 'invalid')
  const name = file.name.replace(/[\\/]/g, '_').trim().slice(0, 200) || `contratto.${ext}`
  const found = await withUserDb(ctx.userId, async tx => {
    const [c] = await tx
      .select({ id: contracts.id })
      .from(contracts)
      .where(and(eq(contracts.accountId, ctx.accountId), eq(contracts.id, contractId)))
    if (!c) return null
    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(contractFiles)
      .where(and(eq(contractFiles.accountId, ctx.accountId), eq(contractFiles.contractId, contractId)))
    return n
  })
  if (found === null) return fail('Contratto non trovato', 'not_found')
  if (found >= MAX_FILES) return fail(`Un contratto tiene al massimo ${MAX_FILES} file: eliminane uno prima`, 'limit_reached')
  // Flat under the account, so that the deletion of the account finds every file.
  const path = `${ctx.accountId}/${contractId}-${randomUUID()}.${ext}`
  const { error } = await storage().upload(path, file, { contentType: file.type, upsert: false })
  if (error) return fail('Non è stato possibile caricare il file. Riprova.', 'invalid')
  try {
    return await withUserDb(ctx.userId, async tx => {
      const [row] = await tx
        .insert(contractFiles)
        .values({ accountId: ctx.accountId, contractId, name, path, contentType: file.type, size: file.size, uploadedBy: ctx.userId })
        .returning({ id: contractFiles.id })
      return ok({ id: row.id })
    })
  } catch (e) {
    await storage().remove([path])
    throw e
  }
}

/** A link valid for 5 minutes, only after the permission of whoever asks. */
export async function contractFileUrlFor(ctx: ServiceCtx, fileId: string): Promise<ActionResult<{ url: string }>> {
  const denied = requirePermission(ctx, 'sales', 'view')
  if (denied) return denied
  if (!uuid.safeParse(fileId).success) return fail('File non trovato', 'not_found')
  const [f] = await withUserDb(ctx.userId, tx =>
    tx
      .select({ path: contractFiles.path, name: contractFiles.name })
      .from(contractFiles)
      .where(and(eq(contractFiles.accountId, ctx.accountId), eq(contractFiles.id, fileId))),
  )
  if (!f || !f.path.startsWith(`${ctx.accountId}/`)) return fail('File non trovato', 'not_found')
  const { data, error } = await storage().createSignedUrl(f.path, 300, { download: f.name })
  if (error || !data) return fail('Il file non si apre in questo momento. Riprova.', 'invalid')
  return ok({ url: data.signedUrl })
}

export async function deleteContractFileFor(ctx: ServiceCtx, fileId: string): Promise<ActionResult<null>> {
  const can = await writable(ctx)
  if (!can.ok) return can
  if (!uuid.safeParse(fileId).success) return fail('File non trovato', 'not_found')
  const [f] = await withUserDb(ctx.userId, tx =>
    tx
      .delete(contractFiles)
      .where(and(eq(contractFiles.accountId, ctx.accountId), eq(contractFiles.id, fileId)))
      .returning({ path: contractFiles.path }),
  )
  if (!f) return fail('File non trovato', 'not_found')
  await storage().remove([f.path])
  return ok(null)
}

// --- From a won deal (choice 7A) ---------------------------------------------------------------------------------

export type ContractDraft = { title: string; valueCents: number; contactId: string | null; companyId: string | null; dealId: string; quoteId: string | null }

/** What "Crea contratto" fills in from a deal: its customer, its value and its last accepted quote. */
export async function draftFromDeal(tx: Tx, accountId: string, dealId: string): Promise<ContractDraft | null> {
  if (!uuid.safeParse(dealId).success) return null
  const [d] = await tx
    .select({ id: deals.id, title: deals.title, valueCents: deals.valueCents, contactId: deals.contactId, companyId: deals.companyId })
    .from(deals)
    .where(and(eq(deals.accountId, accountId), eq(deals.id, dealId)))
  if (!d) return null
  const [q] = await tx
    .select({ id: quotes.id })
    .from(quotes)
    .where(and(eq(quotes.accountId, accountId), eq(quotes.dealId, dealId), eq(quotes.status, 'accepted')))
    .orderBy(desc(quotes.answeredAt))
    .limit(1)
  return { title: d.title, valueCents: d.valueCents, contactId: d.contactId, companyId: d.companyId, dealId: d.id, quoteId: q?.id ?? null }
}
