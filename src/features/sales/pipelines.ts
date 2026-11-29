import 'server-only'
import { and, asc, count, eq, isNull, sql } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { deals, salesPipelines, salesStages, type StageKind } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { requirePermission } from '@/features/members/permissions'
import { recordAudit } from '@/features/audit/record'

// Pipelines and stages (plan tappa 7, Task 2): lists of the business, changed with settings.edit.

export const MAX_PIPELINES = 10
export const MAX_STAGES = 12

export type Stage = { id: string; name: string; position: number; kind: StageKind; probability: number | null }
export type Pipeline = { id: string; name: string; position: number; stages: Stage[] }

/** Active pipelines with their stages in order. Read with sales.view (RLS). */
export async function listPipelines(tx: Tx, accountId: string): Promise<Pipeline[]> {
  const ps = await tx
    .select({ id: salesPipelines.id, name: salesPipelines.name, position: salesPipelines.position })
    .from(salesPipelines)
    .where(and(eq(salesPipelines.accountId, accountId), isNull(salesPipelines.archivedAt)))
    .orderBy(asc(salesPipelines.position), asc(salesPipelines.createdAt))
  if (ps.length === 0) return []
  const ss = await tx
    .select({
      id: salesStages.id,
      pipelineId: salesStages.pipelineId,
      name: salesStages.name,
      position: salesStages.position,
      kind: salesStages.kind,
      probability: salesStages.probability,
    })
    .from(salesStages)
    .where(eq(salesStages.accountId, accountId))
    .orderBy(asc(salesStages.position))
  return ps.map(p => ({
    ...p,
    stages: ss.filter(s => s.pipelineId === p.id).map(s => ({ id: s.id, name: s.name, position: s.position, kind: s.kind, probability: s.probability })),
  }))
}

const cleanName = (s: string, max: number) => {
  const v = s.replace(/\s+/g, ' ').trim()
  return v.length >= 1 && v.length <= max ? v : null
}

async function audit(tx: Tx, ctx: ServiceCtx, details: Record<string, unknown>) {
  await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'pipeline_changed', details })
}

export async function createPipelineFor(ctx: ServiceCtx, input: { name: string }): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  const name = cleanName(input.name, 80)
  if (!name) return fail('Scrivi il nome del percorso (fino a 80 caratteri)', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const [{ n }] = await tx
      .select({ n: count() })
      .from(salesPipelines)
      .where(and(eq(salesPipelines.accountId, ctx.accountId), isNull(salesPipelines.archivedAt)))
    if (n >= MAX_PIPELINES) return fail(`Puoi avere al massimo ${MAX_PIPELINES} percorsi di vendita`, 'invalid')
    const [p] = await tx.insert(salesPipelines).values({ accountId: ctx.accountId, name, position: n }).returning({ id: salesPipelines.id })
    await tx.insert(salesStages).values([
      { accountId: ctx.accountId, pipelineId: p.id, name: 'Nuovo contatto', position: 0, kind: 'open', probability: 10 },
      { accountId: ctx.accountId, pipelineId: p.id, name: 'In trattativa', position: 1, kind: 'open', probability: 50 },
      { accountId: ctx.accountId, pipelineId: p.id, name: 'Vinta', position: 2, kind: 'won', probability: 100 },
      { accountId: ctx.accountId, pipelineId: p.id, name: 'Persa', position: 3, kind: 'lost', probability: 0 },
    ])
    await audit(tx, ctx, { op: 'pipeline_created', name })
    return ok({ id: p.id })
  })
}

export async function renamePipelineFor(ctx: ServiceCtx, id: string, input: { name: string }): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  const name = cleanName(input.name, 80)
  if (!name) return fail('Scrivi il nome del percorso (fino a 80 caratteri)', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const r = await tx
      .update(salesPipelines)
      .set({ name })
      .where(and(eq(salesPipelines.accountId, ctx.accountId), eq(salesPipelines.id, id)))
      .returning({ id: salesPipelines.id })
    if (r.length === 0) return fail('Percorso non trovato', 'not_found')
    await audit(tx, ctx, { op: 'pipeline_renamed', id, name })
    return ok(null)
  })
}

/** Out of the board, kept in the reports. The last active pipeline stays. */
export async function archivePipelineFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const active = await listPipelines(tx, ctx.accountId)
    if (!active.some(p => p.id === id)) return fail('Percorso non trovato', 'not_found')
    if (active.length === 1) return fail('Serve almeno un percorso di vendita', 'invalid')
    await tx
      .update(salesPipelines)
      .set({ archivedAt: new Date() })
      .where(and(eq(salesPipelines.accountId, ctx.accountId), eq(salesPipelines.id, id)))
    await audit(tx, ctx, { op: 'pipeline_archived', id })
    return ok(null)
  })
}

async function pipelineOf(tx: Tx, ctx: ServiceCtx, pipelineId: string): Promise<Pipeline | null> {
  return (await listPipelines(tx, ctx.accountId)).find(p => p.id === pipelineId) ?? null
}

async function renumber(tx: Tx, stages: { id: string }[]) {
  for (const [i, s] of stages.entries()) await tx.update(salesStages).set({ position: i }).where(eq(salesStages.id, s.id))
}

/** A new open stage, before "Vinta" and "Persa". */
export async function addStageFor(ctx: ServiceCtx, pipelineId: string, input: { name: string }): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  const name = cleanName(input.name, 60)
  if (!name) return fail('Scrivi il nome della fase (fino a 60 caratteri)', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const p = await pipelineOf(tx, ctx, pipelineId)
    if (!p) return fail('Percorso non trovato', 'not_found')
    if (p.stages.length >= MAX_STAGES) return fail(`Un percorso ha al massimo ${MAX_STAGES} fasi`, 'invalid')
    const at = p.stages.filter(s => s.kind === 'open').length
    const [s] = await tx
      .insert(salesStages)
      .values({ accountId: ctx.accountId, pipelineId, name, position: at, kind: 'open', probability: null })
      .returning({ id: salesStages.id })
    const open = p.stages.filter(x => x.kind === 'open')
    const closed = p.stages.filter(x => x.kind !== 'open')
    await renumber(tx, [...open, { id: s.id }, ...closed])
    await audit(tx, ctx, { op: 'stage_added', pipelineId, name })
    return ok({ id: s.id })
  })
}

export async function updateStageFor(
  ctx: ServiceCtx,
  stageId: string,
  input: { name: string; probability: number | null },
): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  const name = cleanName(input.name, 60)
  if (!name) return fail('Scrivi il nome della fase (fino a 60 caratteri)', 'invalid')
  const probability = input.probability === null ? null : Math.round(input.probability)
  if (probability !== null && !(probability >= 0 && probability <= 100)) return fail('La probabilità va da 0 a 100', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const r = await tx
      .update(salesStages)
      .set({ name, probability })
      .where(and(eq(salesStages.accountId, ctx.accountId), eq(salesStages.id, stageId)))
      .returning({ id: salesStages.id })
    if (r.length === 0) return fail('Fase non trovata', 'not_found')
    await audit(tx, ctx, { op: 'stage_updated', stageId, name, probability })
    return ok(null)
  })
}

/** Open stages move among themselves; "Vinta" and "Persa" stay at the end. */
export async function moveStageFor(ctx: ServiceCtx, stageId: string, direction: -1 | 1): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const [row] = await tx
      .select({ pipelineId: salesStages.pipelineId })
      .from(salesStages)
      .where(and(eq(salesStages.accountId, ctx.accountId), eq(salesStages.id, stageId)))
    const p = row && (await pipelineOf(tx, ctx, row.pipelineId))
    if (!p) return fail('Fase non trovata', 'not_found')
    const open = p.stages.filter(s => s.kind === 'open')
    const i = open.findIndex(s => s.id === stageId)
    const j = i + direction
    if (i < 0 || j < 0 || j >= open.length) return ok(null)
    ;[open[i], open[j]] = [open[j], open[i]]
    await renumber(tx, [...open, ...p.stages.filter(s => s.kind !== 'open')])
    await audit(tx, ctx, { op: 'stage_moved', stageId, direction })
    return ok(null)
  })
}

/**
 * Removes a stage. Its deals go to `moveTo` (another stage of the same pipeline). A pipeline keeps at least one
 * open stage, one "won" and one "lost".
 */
export async function deleteStageFor(ctx: ServiceCtx, stageId: string, moveTo: string | null): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const [row] = await tx
      .select({ pipelineId: salesStages.pipelineId, kind: salesStages.kind })
      .from(salesStages)
      .where(and(eq(salesStages.accountId, ctx.accountId), eq(salesStages.id, stageId)))
    const p = row && (await pipelineOf(tx, ctx, row.pipelineId))
    if (!p) return fail('Fase non trovata', 'not_found')
    if (p.stages.filter(s => s.kind === row.kind).length === 1)
      return fail(
        row.kind === 'open' ? 'Serve almeno una fase aperta' : row.kind === 'won' ? 'Serve una fase "Vinta"' : 'Serve una fase "Persa"',
        'invalid',
      )
    const [{ n }] = await tx
      .select({ n: count() })
      .from(deals)
      .where(and(eq(deals.accountId, ctx.accountId), eq(deals.stageId, stageId)))
    if (n > 0) {
      const target = p.stages.find(s => s.id === moveTo && s.id !== stageId)
      if (!target) return fail('Scegli in quale fase spostare le trattative di questa fase', 'invalid')
      await tx
        .update(deals)
        .set({ stageId: target.id, stageChangedAt: sql`now()` })
        .where(and(eq(deals.accountId, ctx.accountId), eq(deals.stageId, stageId)))
    }
    await tx.delete(salesStages).where(and(eq(salesStages.accountId, ctx.accountId), eq(salesStages.id, stageId)))
    await renumber(
      tx,
      p.stages.filter(s => s.id !== stageId),
    )
    await audit(tx, ctx, { op: 'stage_deleted', stageId, movedTo: n > 0 ? moveTo : null, deals: n })
    return ok(null)
  })
}
