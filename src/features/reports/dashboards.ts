import 'server-only'
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { dashboards, dashboardTiles, reports } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { accountCatalog } from './run'
import { cleanVisibleTo, type ReportCtx } from './service'
import { PERIOD_PRESETS, TIME_GRAINS, type PeriodPreset, type ReportSpec, type TimeGrain } from './spec'
import { DASHBOARD_TEMPLATES, focusTiles, templateTiles } from './templates'

// Dashboards (plan tappa 6, Task 9): tiles of saved reports on a 12-column grid, a period for the whole page,
// the roles that see it. The personal start page is a dashboard too (kind 'home', Task 11).

export const MAX_TILES = 24
export const MAX_DASHBOARDS = 50
export const WIDTHS = [3, 6, 9, 12] as const
export type Builtin = 'todo' | 'kpis' | 'weekly'

export type Tile = {
  id: string
  position: number
  width: number
  height: number
  title: string | null
  builtin: Builtin | null
  report: { id: string; name: string; spec: ReportSpec } | null
}

export type Dashboard = {
  id: string
  name: string
  kind: 'custom' | 'home'
  period: PeriodPreset
  visibleTo: string[]
  createdBy: string | null
  templateKey: string | null
  tiles: Tile[]
}

const asPeriod = (p: string): PeriodPreset => (PERIOD_PRESETS.includes(p as PeriodPreset) ? (p as PeriodPreset) : '30g')

export async function listDashboards(tx: Tx, accountId: string): Promise<{ id: string; name: string; tiles: number; visibleTo: string[] }[]> {
  return tx
    .select({ id: dashboards.id, name: dashboards.name, visibleTo: dashboards.visibleTo, tiles: count(dashboardTiles.id) })
    .from(dashboards)
    .leftJoin(dashboardTiles, eq(dashboardTiles.dashboardId, dashboards.id))
    .where(and(eq(dashboards.accountId, accountId), eq(dashboards.kind, 'custom')))
    .groupBy(dashboards.id)
    .orderBy(asc(dashboards.name))
}

/** A dashboard with its tiles; a tile whose report the user cannot read keeps its place with `report: null`. */
export async function getDashboard(tx: Tx, accountId: string, id: string): Promise<Dashboard | null> {
  const [d] = await tx
    .select()
    .from(dashboards)
    .where(and(eq(dashboards.accountId, accountId), eq(dashboards.id, id)))
  if (!d) return null
  return { ...dashboardOf(d), tiles: await tilesOf(tx, d.id) }
}

function dashboardOf(d: typeof dashboards.$inferSelect): Omit<Dashboard, 'tiles'> {
  return { id: d.id, name: d.name, kind: d.kind, period: asPeriod(d.period), visibleTo: d.visibleTo, createdBy: d.createdBy, templateKey: d.templateKey }
}

async function tilesOf(tx: Tx, dashboardId: string): Promise<Tile[]> {
  const rows = await tx
    .select({
      id: dashboardTiles.id,
      position: dashboardTiles.position,
      width: dashboardTiles.width,
      height: dashboardTiles.height,
      title: dashboardTiles.title,
      builtin: dashboardTiles.builtin,
      reportId: dashboardTiles.reportId,
      reportName: reports.name,
      spec: reports.spec,
    })
    .from(dashboardTiles)
    .leftJoin(reports, eq(reports.id, dashboardTiles.reportId))
    .where(eq(dashboardTiles.dashboardId, dashboardId))
    .orderBy(asc(dashboardTiles.position))
  return rows.map(r => ({
    id: r.id,
    position: r.position,
    width: r.width,
    height: r.height,
    title: r.title,
    builtin: (r.builtin as Builtin | null) ?? null,
    report: r.reportId && r.reportName && r.spec ? { id: r.reportId, name: r.reportName, spec: r.spec as unknown as ReportSpec } : null,
  }))
}

/** The personal start page of the user, if they made one (Task 11). */
export async function getHome(tx: Tx, accountId: string, userId: string): Promise<Dashboard | null> {
  const [d] = await tx
    .select()
    .from(dashboards)
    .where(and(eq(dashboards.accountId, accountId), eq(dashboards.kind, 'home'), eq(dashboards.ownerUserId, userId)))
  return d ? { ...dashboardOf(d), tiles: await tilesOf(tx, d.id) } : null
}

const nameInput = z.string().trim().min(1, 'Dai un nome alla dashboard').max(120, 'Il nome è troppo lungo')

export async function createDashboardFor(ctx: ServiceCtx, input: { name: string; visibleTo?: string[] }): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'reports', 'edit')
  if (denied) return denied
  const name = nameInput.safeParse(input.name)
  if (!name.success) return fail(name.error.issues[0].message, 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const [{ n }] = await tx
      .select({ n: count() })
      .from(dashboards)
      .where(and(eq(dashboards.accountId, ctx.accountId), eq(dashboards.kind, 'custom')))
    if (n >= MAX_DASHBOARDS) return fail(`Al massimo ${MAX_DASHBOARDS} dashboard per attività`, 'conflict')
    const visibleTo = await cleanVisibleTo(tx, ctx.accountId, input.visibleTo ?? [])
    const [d] = await tx
      .insert(dashboards)
      .values({ accountId: ctx.accountId, name: name.data, visibleTo, createdBy: ctx.userId })
      .returning({ id: dashboards.id })
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'dashboard_created',
      entityType: 'dashboard',
      entityId: d.id,
      details: { name: name.data },
    })
    return ok({ id: d.id })
  })
}

/** A ready-made dashboard (Task 10): its reports are saved one by one, then placed on a new dashboard. */
export async function createFromTemplateFor(ctx: ReportCtx, key: string, focus?: { param: string; value: string }): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'reports', 'edit')
  if (denied) return denied
  const template = DASHBOARD_TEMPLATES.find(t => t.key === key)
  if (!template) return fail('Modello non trovato', 'not_found')
  return withUserDb(ctx.userId, async tx => {
    const all = templateTiles(template, { role: ctx.role, modules: ctx.modules ?? {}, catalog: await accountCatalog(tx, ctx.accountId) })
    // "Vedi i numeri" of one thing (Report pronti, tappa 12): only the tiles about it.
    const focused = focus ? focusTiles(all, template, focus.param, focus.value) : all
    if (!focused) return fail('Modello non trovato', 'not_found')
    const tiles = focused
    if (!tiles.length) return fail('Questo modello usa parti del CRM spente o che il tuo ruolo non vede', 'forbidden')
    const name = (focus ? `${template.name}: ${focus.value.trim()}` : template.name).slice(0, 120)
    const [{ n }] = await tx
      .select({ n: count() })
      .from(dashboards)
      .where(and(eq(dashboards.accountId, ctx.accountId), eq(dashboards.kind, 'custom')))
    if (n >= MAX_DASHBOARDS) return fail(`Al massimo ${MAX_DASHBOARDS} dashboard per attività`, 'conflict')
    const made = await tx
      .insert(reports)
      .values(
        tiles.map(t => ({
          accountId: ctx.accountId,
          name: t.name,
          spec: t.spec as unknown as Record<string, unknown>,
          templateKey: template.key,
          createdBy: ctx.userId,
        })),
      )
      .returning({ id: reports.id })
    const [d] = await tx
      .insert(dashboards)
      .values({ accountId: ctx.accountId, name, templateKey: template.key, createdBy: ctx.userId })
      .returning({ id: dashboards.id })
    await tx.insert(dashboardTiles).values(
      tiles.map((t, position) => ({ accountId: ctx.accountId, dashboardId: d.id, reportId: made[position].id, position, width: t.width, height: t.height })),
    )
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'dashboard_created',
      entityType: 'dashboard',
      entityId: d.id,
      details: { name: template.name, template: template.key },
    })
    return ok({ id: d.id })
  })
}

/** The tiles a personal start page begins with: the same things as the usual start page (Task 11). */
export const HOME_START: { builtin: Builtin; width: number; height: number }[] = [
  { builtin: 'todo', width: 6, height: 2 },
  { builtin: 'weekly', width: 6, height: 2 },
  { builtin: 'kpis', width: 12, height: 1 },
]

/** "Personalizza": the personal start page of the user, made from the usual one the first time. */
export async function personalizeHomeFor(ctx: ServiceCtx): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'reports', 'view')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const existing = await getHome(tx, ctx.accountId, ctx.userId)
    if (existing) return ok({ id: existing.id })
    const [d] = await tx
      .insert(dashboards)
      .values({ accountId: ctx.accountId, name: 'Pagina iniziale', kind: 'home', ownerUserId: ctx.userId, createdBy: ctx.userId })
      .onConflictDoNothing()
      .returning({ id: dashboards.id })
    if (!d) {
      const again = await getHome(tx, ctx.accountId, ctx.userId)
      return again ? ok({ id: again.id }) : fail('Non riesco a preparare la pagina iniziale', 'conflict')
    }
    await tx.insert(dashboardTiles).values(HOME_START.map((t, position) => ({ accountId: ctx.accountId, dashboardId: d.id, position, ...t })))
    return ok({ id: d.id })
  })
}

/** "Torna com'era": the personal start page goes away and the usual one comes back. */
export async function resetHomeFor(ctx: ServiceCtx): Promise<ActionResult<null>> {
  return withUserDb(ctx.userId, async tx => {
    await tx
      .delete(dashboards)
      .where(and(eq(dashboards.accountId, ctx.accountId), eq(dashboards.kind, 'home'), eq(dashboards.ownerUserId, ctx.userId)))
    return ok(null)
  })
}

export async function renameDashboardFor(ctx: ServiceCtx, id: string, rawName: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'reports', 'edit')
  if (denied) return denied
  const name = nameInput.safeParse(rawName)
  if (!name.success) return fail(name.error.issues[0].message, 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const r = await tx
      .update(dashboards)
      .set({ name: name.data, updatedAt: new Date() })
      .where(and(eq(dashboards.accountId, ctx.accountId), eq(dashboards.id, id), eq(dashboards.kind, 'custom')))
      .returning({ id: dashboards.id })
    return r.length ? ok(null) : fail('Dashboard non trovata', 'not_found')
  })
}

/** The period of the whole page; who can only look changes it in the address, not here. */
export async function setDashboardPeriodFor(ctx: ServiceCtx, id: string, period: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'reports', 'view')
  if (denied) return denied
  if (!PERIOD_PRESETS.includes(period as PeriodPreset)) return fail('Periodo non valido', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const r = await tx
      .update(dashboards)
      .set({ period, updatedAt: new Date() })
      .where(and(eq(dashboards.accountId, ctx.accountId), eq(dashboards.id, id)))
      .returning({ id: dashboards.id })
    return r.length ? ok(null) : fail('Non puoi cambiare questa dashboard', 'forbidden')
  })
}

export async function shareDashboardFor(ctx: ServiceCtx, id: string, roleIds: string[]): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'reports', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const visibleTo = await cleanVisibleTo(tx, ctx.accountId, roleIds)
    const r = await tx
      .update(dashboards)
      .set({ visibleTo, updatedAt: new Date() })
      .where(and(eq(dashboards.accountId, ctx.accountId), eq(dashboards.id, id), eq(dashboards.kind, 'custom')))
      .returning({ id: dashboards.id })
    if (!r.length) return fail('Dashboard non trovata', 'not_found')
    // The reports of the tiles follow: whoever sees the dashboard sees its reports.
    const ids = (await tilesOf(tx, id)).flatMap(t => (t.report ? [t.report.id] : []))
    if (ids.length)
      await tx
        .update(reports)
        .set({ visibleTo: sql`(select coalesce(array_agg(distinct x), '{}') from unnest(${reports.visibleTo} || ${`{${visibleTo.join(',')}}`}::uuid[]) x)` })
        .where(and(eq(reports.accountId, ctx.accountId), inArray(reports.id, ids)))
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'dashboard_shared',
      entityType: 'dashboard',
      entityId: id,
      details: { roles: visibleTo },
    })
    return ok(null)
  })
}

export async function deleteDashboardFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'reports', 'delete')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const gone = await tx
      .delete(dashboards)
      .where(and(eq(dashboards.accountId, ctx.accountId), eq(dashboards.id, id), eq(dashboards.kind, 'custom')))
      .returning({ name: dashboards.name })
    if (!gone.length) return fail('Dashboard non trovata', 'not_found')
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'dashboard_deleted',
      entityType: 'dashboard',
      entityId: id,
      details: { name: gone[0].name },
    })
    return ok(null)
  })
}

const sizeOk = (w: number, h: number) => (WIDTHS as readonly number[]).includes(w) && Number.isInteger(h) && h >= 1 && h <= 4

/** Adds a saved report at the end (the database decides who may: editors on shared dashboards, the owner on the start page). */
export async function addTileFor(ctx: ServiceCtx, dashboardId: string, reportId: string, width = 6, height = 2): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'reports', 'view')
  if (denied) return denied
  if (!sizeOk(width, height)) return fail('Misura non valida', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const [d] = await tx
      .select({ id: dashboards.id })
      .from(dashboards)
      .where(and(eq(dashboards.accountId, ctx.accountId), eq(dashboards.id, dashboardId)))
    const [r] = await tx
      .select({ id: reports.id })
      .from(reports)
      .where(and(eq(reports.accountId, ctx.accountId), eq(reports.id, reportId)))
    if (!d || !r) return fail('Dashboard o report non trovati', 'not_found')
    const [{ n, last }] = await tx
      .select({ n: count(), last: sql<number>`coalesce(max(${dashboardTiles.position}), -1)::int` })
      .from(dashboardTiles)
      .where(eq(dashboardTiles.dashboardId, dashboardId))
    if (n >= MAX_TILES) return fail(`Al massimo ${MAX_TILES} riquadri per dashboard`, 'conflict')
    try {
      const [t] = await tx
        .insert(dashboardTiles)
        .values({ accountId: ctx.accountId, dashboardId, reportId, position: last + 1, width, height })
        .returning({ id: dashboardTiles.id })
      return ok({ id: t.id })
    } catch {
      return fail('Non puoi cambiare questa dashboard', 'forbidden')
    }
  })
}

const layoutInput = z
  .array(z.object({ id: z.string().uuid(), width: z.number().int(), height: z.number().int() }))
  .max(MAX_TILES)
  .refine(xs => xs.every(x => sizeOk(x.width, x.height)), 'Misura non valida')

/** The order and the sizes of the tiles, saved after every move (the order of the array is the new order). */
export async function saveLayoutFor(
  ctx: ServiceCtx,
  dashboardId: string,
  layout: { id: string; width: number; height: number }[],
): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'reports', 'view')
  if (denied) return denied
  const parsed = layoutInput.safeParse(layout)
  if (!parsed.success) return fail(parsed.error.issues[0].message, 'invalid')
  return withUserDb(ctx.userId, async tx => {
    // "Da fare oggi" stays the first tile of the start page (design §7.3).
    const [todo] = await tx
      .select({ id: dashboardTiles.id })
      .from(dashboardTiles)
      .where(and(eq(dashboardTiles.dashboardId, dashboardId), eq(dashboardTiles.builtin, 'todo')))
    if (todo && parsed.data[0]?.id !== todo.id) return fail('“Da fare oggi” resta il primo riquadro', 'invalid')
    let changed = 0
    for (const [position, t] of parsed.data.entries()) {
      const r = await tx
        .update(dashboardTiles)
        .set({ position, width: t.width, height: t.height })
        .where(and(eq(dashboardTiles.accountId, ctx.accountId), eq(dashboardTiles.dashboardId, dashboardId), eq(dashboardTiles.id, t.id)))
        .returning({ id: dashboardTiles.id })
      changed += r.length
    }
    return changed === parsed.data.length ? ok(null) : fail('Non puoi cambiare questa dashboard', 'forbidden')
  })
}

export async function removeTileFor(ctx: ServiceCtx, dashboardId: string, tileId: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'reports', 'view')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const r = await tx
      .delete(dashboardTiles)
      .where(
        and(
          eq(dashboardTiles.accountId, ctx.accountId),
          eq(dashboardTiles.dashboardId, dashboardId),
          eq(dashboardTiles.id, tileId),
          // "Da fare oggi" never leaves the start page (design §7.3).
          sql`${dashboardTiles.builtin} is distinct from 'todo'`,
        ),
      )
      .returning({ id: dashboardTiles.id })
    return r.length ? ok(null) : fail('Non puoi togliere questo riquadro', 'forbidden')
  })
}

/** True when the dashboard period applies to the report: it is about a time, or divides by time. */
export function usesTime(spec: ReportSpec): boolean {
  return spec.split.some(s => s.grain) || (!!spec.period && !('preset' in spec.period && spec.period.preset === 'tutto'))
}

const FINEST: Partial<Record<PeriodPreset, TimeGrain>> = { '7g': 'day', '30g': 'week' }

/** On a short dashboard period a division by month becomes by week (30 days) or by day (7 days), so a line is not a single dot. */
export function fitGrain(spec: ReportSpec, period: PeriodPreset): ReportSpec {
  const finest = FINEST[period]
  if (!finest) return spec
  const at = TIME_GRAINS.indexOf(finest)
  return { ...spec, split: spec.split.map(s => (s.grain && TIME_GRAINS.indexOf(s.grain) > at ? { ...s, grain: finest } : s)) }
}
