import 'server-only'
import { and, asc, count, desc, eq, ilike, isNull, lte, sql, sum, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { companies, contacts, deals, memberships, salesStages, type StageKind } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { formatEuro } from '@/lib/money'
import type { ServiceCtx } from '@/lib/service-ctx'
import { requirePermission } from '@/features/members/permissions'
import { recordAudit } from '@/features/audit/record'
import { recordTimeline } from '@/features/timeline/service'
import { listPipelines, type Pipeline } from './pipelines'

// Deals on a board (plan tappa 7, Task 3). Values in cents, VAT excluded.

export const COLUMN_LIMIT = 200

/** Suggested reasons for a lost deal; a free text is always allowed. */
export const LOST_REASONS = ['Prezzo troppo alto', 'Ha scelto un concorrente', 'Non risponde più', 'Rimandato a più avanti', 'Non era quello che cercava']

export type DealCard = {
  id: string
  title: string
  valueCents: number
  expectedCloseOn: string | null
  ownerUserId: string | null
  stageId: string
  customer: string | null
  contactId: string | null
  companyId: string | null
  stageChangedAt: Date
}

export type BoardColumn = { stage: Pipeline['stages'][number]; deals: DealCard[]; count: number; totalCents: number }

export type DealFilters = { ownerUserId?: string | null; closeBy?: string | null; q?: string | null }

const customer = sql<
  string | null
>`coalesce(nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), ''), ${contacts.email}, ${companies.name})`

const cardColumns = {
  id: deals.id,
  title: deals.title,
  valueCents: deals.valueCents,
  expectedCloseOn: deals.expectedCloseOn,
  ownerUserId: deals.ownerUserId,
  stageId: deals.stageId,
  customer,
  contactId: deals.contactId,
  companyId: deals.companyId,
  stageChangedAt: deals.stageChangedAt,
}

function filterWhere(accountId: string, pipelineId: string, f: DealFilters): SQL {
  const parts: SQL[] = [eq(deals.accountId, accountId), eq(deals.pipelineId, pipelineId), isNull(deals.deletedAt)]
  if (f.ownerUserId) parts.push(eq(deals.ownerUserId, f.ownerUserId))
  if (f.closeBy) parts.push(lte(deals.expectedCloseOn, f.closeBy))
  if (f.q?.trim()) parts.push(ilike(deals.title, `%${f.q.trim().replace(/[\\%_]/g, m => `\\${m}`)}%`))
  return and(...parts)!
}

/** The columns of a pipeline: up to COLUMN_LIMIT deals each, with the count and the total of the whole column. */
export async function loadBoard(tx: Tx, accountId: string, pipeline: Pipeline, f: DealFilters = {}): Promise<BoardColumn[]> {
  const where = filterWhere(accountId, pipeline.id, f)
  const totals = await tx
    .select({ stageId: deals.stageId, n: count(), total: sum(deals.valueCents) })
    .from(deals)
    .where(where)
    .groupBy(deals.stageId)
  // One query for every column: the newest COLUMN_LIMIT per stage.
  const ranked = tx
    .select({
      ...cardColumns,
      customer: sql<string | null>`${customer}`.as('customer'),
      rn: sql<number>`row_number() over (partition by ${deals.stageId} order by ${deals.stageChangedAt} desc)`.as('rn'),
    })
    .from(deals)
    .leftJoin(contacts, eq(contacts.id, deals.contactId))
    .leftJoin(companies, eq(companies.id, deals.companyId))
    .where(where)
    .as('ranked')
  const rows = await tx.select().from(ranked).where(lte(ranked.rn, COLUMN_LIMIT)).orderBy(desc(ranked.stageChangedAt))
  return pipeline.stages.map(stage => {
    const t = totals.find(x => x.stageId === stage.id)
    return {
      stage,
      deals: rows
        .filter(r => r.stageId === stage.id)
        .map(r => ({
          id: r.id,
          title: r.title,
          valueCents: r.valueCents,
          expectedCloseOn: r.expectedCloseOn,
          ownerUserId: r.ownerUserId,
          stageId: r.stageId,
          customer: r.customer,
          contactId: r.contactId,
          companyId: r.companyId,
          stageChangedAt: r.stageChangedAt,
        })),
      count: t?.n ?? 0,
      totalCents: Number(t?.total ?? 0),
    }
  })
}

export type DealRow = DealCard & { stageName: string; stageKind: StageKind; createdAt: Date }

/** All the deals of a pipeline, for the table and the Excel file. */
export async function listDeals(tx: Tx, accountId: string, pipelineId: string, f: DealFilters = {}, limit = 5000): Promise<DealRow[]> {
  return tx
    .select({ ...cardColumns, stageName: salesStages.name, stageKind: salesStages.kind, createdAt: deals.createdAt })
    .from(deals)
    .innerJoin(salesStages, eq(salesStages.id, deals.stageId))
    .leftJoin(contacts, eq(contacts.id, deals.contactId))
    .leftJoin(companies, eq(companies.id, deals.companyId))
    .where(filterWhere(accountId, pipelineId, f))
    .orderBy(asc(salesStages.position), desc(deals.stageChangedAt))
    .limit(limit)
}

export type DealDetail = DealRow & {
  pipelineId: string
  lostReason: string | null
  wonAt: Date | null
  lostAt: Date | null
  contactName: string | null
  companyName: string | null
  custom: Record<string, unknown>
}

export async function getDeal(tx: Tx, accountId: string, id: string): Promise<DealDetail | null> {
  const [d] = await tx
    .select({
      ...cardColumns,
      stageName: salesStages.name,
      stageKind: salesStages.kind,
      createdAt: deals.createdAt,
      pipelineId: deals.pipelineId,
      lostReason: deals.lostReason,
      wonAt: deals.wonAt,
      lostAt: deals.lostAt,
      contactName: sql<string | null>`nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), '')`,
      companyName: companies.name,
      custom: deals.custom,
    })
    .from(deals)
    .innerJoin(salesStages, eq(salesStages.id, deals.stageId))
    .leftJoin(contacts, eq(contacts.id, deals.contactId))
    .leftJoin(companies, eq(companies.id, deals.companyId))
    .where(and(eq(deals.accountId, accountId), eq(deals.id, id), isNull(deals.deletedAt)))
  return d ?? null
}

/** Open deals of a person or a company, for their page. */
export async function dealsOf(tx: Tx, accountId: string, link: { contactId?: string; companyId?: string }): Promise<DealRow[]> {
  return tx
    .select({ ...cardColumns, stageName: salesStages.name, stageKind: salesStages.kind, createdAt: deals.createdAt })
    .from(deals)
    .innerJoin(salesStages, eq(salesStages.id, deals.stageId))
    .leftJoin(contacts, eq(contacts.id, deals.contactId))
    .leftJoin(companies, eq(companies.id, deals.companyId))
    .where(
      and(eq(deals.accountId, accountId), isNull(deals.deletedAt), link.contactId ? eq(deals.contactId, link.contactId) : eq(deals.companyId, link.companyId!)),
    )
    .orderBy(desc(deals.createdAt))
    .limit(50)
}

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .optional()

export const dealInput = z.object({
  title: z.string().trim().min(1, 'Scrivi il titolo della trattativa').max(160, 'Il titolo è troppo lungo'),
  valueCents: z.number().int().min(0, 'Il valore non può essere negativo').max(10_000_000_000, 'Il valore è troppo alto'),
  expectedCloseOn: isoDate,
  ownerUserId: z.string().uuid().nullable().optional(),
  contactId: z.string().uuid().nullable().optional(),
  companyId: z.string().uuid().nullable().optional(),
  pipelineId: z.string().uuid().optional(),
  stageId: z.string().uuid().optional(),
})
export type DealInput = z.input<typeof dealInput>

async function checkLinks(tx: Tx, accountId: string, d: { contactId?: string | null; companyId?: string | null; ownerUserId?: string | null }) {
  if (d.contactId) {
    const r = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.accountId, accountId), eq(contacts.id, d.contactId), isNull(contacts.deletedAt)))
    if (r.length === 0) return 'Persona non trovata'
  }
  if (d.companyId) {
    const r = await tx
      .select({ id: companies.id })
      .from(companies)
      .where(and(eq(companies.accountId, accountId), eq(companies.id, d.companyId)))
    if (r.length === 0) return 'Azienda non trovata'
  }
  if (d.ownerUserId) {
    const r = await tx
      .select({ id: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.accountId, accountId), eq(memberships.userId, d.ownerUserId)))
    if (r.length === 0) return 'Il responsabile non fa parte dell’attività'
  }
  return null
}

/** The timeline of the deal and of the person and the company linked to it. */
async function tell(tx: Tx, ctx: ServiceCtx, d: { id: string; contactId: string | null; companyId: string | null }, data: Record<string, unknown>) {
  const targets: { entityType: 'deal' | 'contact' | 'company'; entityId: string }[] = [{ entityType: 'deal', entityId: d.id }]
  if (d.contactId) targets.push({ entityType: 'contact', entityId: d.contactId })
  if (d.companyId) targets.push({ entityType: 'company', entityId: d.companyId })
  for (const t of targets) await recordTimeline(tx, { accountId: ctx.accountId, ...t, kind: 'deal', actorUserId: ctx.userId, data: { ...data, dealId: d.id } })
}

export async function createDealFor(ctx: ServiceCtx, input: DealInput): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'sales', 'edit')
  if (denied) return denied
  const parsed = dealInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Trattativa non valida', 'invalid')
  const v = parsed.data
  return withUserDb(ctx.userId, async tx => {
    const pipelines = await listPipelines(tx, ctx.accountId)
    const pipeline = v.pipelineId ? pipelines.find(p => p.id === v.pipelineId) : pipelines[0]
    if (!pipeline) return fail('Percorso di vendita non trovato', 'not_found')
    const stage = v.stageId ? pipeline.stages.find(s => s.id === v.stageId) : pipeline.stages.find(s => s.kind === 'open')
    if (!stage || stage.kind !== 'open') return fail('Una trattativa nuova parte da una fase aperta', 'invalid')
    const bad = await checkLinks(tx, ctx.accountId, v)
    if (bad) return fail(bad, 'invalid')
    const [d] = await tx
      .insert(deals)
      .values({
        accountId: ctx.accountId,
        pipelineId: pipeline.id,
        stageId: stage.id,
        title: v.title,
        valueCents: v.valueCents,
        expectedCloseOn: v.expectedCloseOn ?? null,
        ownerUserId: v.ownerUserId === undefined ? ctx.userId : v.ownerUserId,
        contactId: v.contactId ?? null,
        companyId: v.companyId ?? null,
        createdBy: ctx.userId,
      })
      .returning({ id: deals.id, contactId: deals.contactId, companyId: deals.companyId })
    await tell(tx, ctx, d, { op: 'created', title: v.title, value: v.valueCents ? formatEuro(v.valueCents) : null })
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'deal_created', entityType: 'deal', entityId: d.id })
    return ok({ id: d.id })
  })
}

export async function updateDealFor(ctx: ServiceCtx, id: string, input: DealInput): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'sales', 'edit')
  if (denied) return denied
  const parsed = dealInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Trattativa non valida', 'invalid')
  const v = parsed.data
  return withUserDb(ctx.userId, async tx => {
    const bad = await checkLinks(tx, ctx.accountId, v)
    if (bad) return fail(bad, 'invalid')
    const r = await tx
      .update(deals)
      .set({
        title: v.title,
        valueCents: v.valueCents,
        expectedCloseOn: v.expectedCloseOn ?? null,
        ownerUserId: v.ownerUserId ?? null,
        contactId: v.contactId ?? null,
        companyId: v.companyId ?? null,
      })
      .where(and(eq(deals.accountId, ctx.accountId), eq(deals.id, id), isNull(deals.deletedAt)))
      .returning({ id: deals.id })
    return r.length ? ok(null) : fail('Trattativa non trovata', 'not_found')
  })
}

/**
 * Moves a deal to another stage of its pipeline. To "lost" it needs a reason; "won" and "lost" set their date,
 * an open stage clears them (the deal is reopened).
 */
export async function moveDealFor(ctx: ServiceCtx, id: string, stageId: string, lostReason?: string | null): Promise<ActionResult<{ kind: StageKind }>> {
  const denied = requirePermission(ctx, 'sales', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const [d] = await tx
      .select({
        id: deals.id,
        title: deals.title,
        pipelineId: deals.pipelineId,
        stageId: deals.stageId,
        valueCents: deals.valueCents,
        contactId: deals.contactId,
        companyId: deals.companyId,
        kind: salesStages.kind,
      })
      .from(deals)
      .innerJoin(salesStages, eq(salesStages.id, deals.stageId))
      .where(and(eq(deals.accountId, ctx.accountId), eq(deals.id, id), isNull(deals.deletedAt)))
      .for('update', { of: deals })
    if (!d) return fail('Trattativa non trovata', 'not_found')
    const [target] = await tx
      .select({ id: salesStages.id, name: salesStages.name, kind: salesStages.kind })
      .from(salesStages)
      .where(and(eq(salesStages.accountId, ctx.accountId), eq(salesStages.id, stageId), eq(salesStages.pipelineId, d.pipelineId)))
    if (!target) return fail('Fase non trovata in questo percorso', 'not_found')
    if (target.id === d.stageId) return ok({ kind: target.kind })
    const reason = lostReason?.replace(/\s+/g, ' ').trim().slice(0, 300) || null
    if (target.kind === 'lost' && !reason) return fail('Scrivi perché la trattativa è persa', 'invalid')
    await tx
      .update(deals)
      .set({
        stageId: target.id,
        stageChangedAt: sql`now()`,
        wonAt: target.kind === 'won' ? sql`now()` : null,
        lostAt: target.kind === 'lost' ? sql`now()` : null,
        lostReason: target.kind === 'lost' ? reason : null,
      })
      .where(eq(deals.id, d.id))
    const op = target.kind === 'won' ? 'won' : target.kind === 'lost' ? 'lost' : d.kind !== 'open' ? 'reopened' : 'moved'
    await tell(tx, ctx, d, { op, title: d.title, stage: target.name, value: d.valueCents ? formatEuro(d.valueCents) : null, reason })
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: target.kind === 'won' ? 'deal_won' : target.kind === 'lost' ? 'deal_lost' : 'deal_stage_changed',
      entityType: 'deal',
      entityId: d.id,
      details: { from: d.stageId, to: target.id, reason },
    })
    return ok({ kind: target.kind })
  })
}

export async function deleteDealFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'sales', 'delete')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const r = await tx
      .update(deals)
      .set({ deletedAt: new Date() })
      .where(and(eq(deals.accountId, ctx.accountId), eq(deals.id, id), isNull(deals.deletedAt)))
      .returning({ id: deals.id, title: deals.title })
    if (r.length === 0) return fail('Trattativa non trovata', 'not_found')
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'deal_deleted',
      entityType: 'deal',
      entityId: id,
      details: { title: r[0].title },
    })
    return ok(null)
  })
}

/** Open deals and their value, for the start page. */
export async function openDealsSummary(tx: Tx, accountId: string): Promise<{ count: number; valueCents: number }> {
  const [r] = await tx
    .select({ n: count(), v: sum(deals.valueCents) })
    .from(deals)
    .innerJoin(salesStages, eq(salesStages.id, deals.stageId))
    .where(and(eq(deals.accountId, accountId), isNull(deals.deletedAt), eq(salesStages.kind, 'open')))
  return { count: r?.n ?? 0, valueCents: Number(r?.v ?? 0) }
}
