import 'server-only'
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { companies, contacts, reports, roles, type Modules } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { can, cleanPermissions, requirePermission } from '@/features/members/permissions'
import { saveSegmentFor } from '@/features/segments/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { ReportError, reportEntities, runReport, type ReportResult } from './run'
import { validateSpec, type ReportSpec } from './spec'
import { accountCatalog } from './run'

// Saved reports (plan tappa 6, Task 8): who may save, run and delete them, and the people behind a number.

export type ReportCtx = ServiceCtx & { modules?: Modules }

export type SavedReport = {
  id: string
  name: string
  description: string | null
  spec: ReportSpec
  visibleTo: string[]
  createdBy: string | null
  updatedAt: Date
}

export async function listReports(tx: Tx, accountId: string): Promise<SavedReport[]> {
  const rows = await tx
    .select({
      id: reports.id,
      name: reports.name,
      description: reports.description,
      spec: reports.spec,
      visibleTo: reports.visibleTo,
      createdBy: reports.createdBy,
      updatedAt: reports.updatedAt,
    })
    .from(reports)
    .where(eq(reports.accountId, accountId))
    .orderBy(asc(reports.name))
  return rows.map(r => ({ ...r, spec: r.spec as unknown as ReportSpec }))
}

export async function getReport(tx: Tx, accountId: string, id: string): Promise<SavedReport | null> {
  const [r] = await tx
    .select({
      id: reports.id,
      name: reports.name,
      description: reports.description,
      spec: reports.spec,
      visibleTo: reports.visibleTo,
      createdBy: reports.createdBy,
      updatedAt: reports.updatedAt,
    })
    .from(reports)
    .where(and(eq(reports.accountId, accountId), eq(reports.id, id)))
  return r ? { ...r, spec: r.spec as unknown as ReportSpec } : null
}

/** The roles a report or a dashboard can be shown to: those that may see reports (design §7.3). */
export async function rolesThatSeeReports(tx: Tx, accountId: string): Promise<{ id: string; name: string; owner: boolean }[]> {
  const rows = await tx
    .select({ id: roles.id, name: roles.name, preset: roles.preset, permissions: roles.permissions })
    .from(roles)
    .where(eq(roles.accountId, accountId))
  return rows
    .map(r => ({ id: r.id, name: r.name, owner: r.preset === 'titolare', permissions: cleanPermissions(r.permissions) }))
    .filter(r => r.owner || r.permissions.reports?.includes('view'))
    .map(({ id, name, owner }) => ({ id, name, owner }))
}

/** Only roles of the account that may see reports; the owner is always included anyway, so it is not stored. */
export async function cleanVisibleTo(tx: Tx, accountId: string, ids: string[]): Promise<string[]> {
  const allowed = await rolesThatSeeReports(tx, accountId)
  return [...new Set(ids)].filter(id => allowed.some(r => r.id === id && !r.owner))
}

const saveInput = z.object({
  name: z.string().trim().min(1, 'Dai un nome al report').max(120, 'Il nome è troppo lungo'),
  description: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform(v => v || null),
  spec: z.unknown(),
  visibleTo: z.array(z.string().uuid()).max(50).optional(),
})

export async function saveReportFor(ctx: ReportCtx, id: string | null, input: z.input<typeof saveInput>): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'reports', 'edit')
  if (denied) return denied
  const parsed = saveInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const checked = validateSpec(parsed.data.spec, { role: ctx.role, catalog: await accountCatalog(tx, ctx.accountId), modules: ctx.modules })
    if (!checked.ok) return fail(checked.error, 'invalid')
    const visibleTo = parsed.data.visibleTo ? await cleanVisibleTo(tx, ctx.accountId, parsed.data.visibleTo) : undefined
    const values = { name: parsed.data.name, description: parsed.data.description, spec: checked.spec as unknown as Record<string, unknown> }
    if (id) {
      const updated = await tx
        .update(reports)
        .set({ ...values, ...(visibleTo ? { visibleTo } : {}), updatedAt: new Date() })
        .where(and(eq(reports.accountId, ctx.accountId), eq(reports.id, id)))
        .returning({ id: reports.id })
      return updated.length ? ok({ id }) : fail('Report non trovato', 'not_found')
    }
    const [row] = await tx
      .insert(reports)
      .values({ ...values, visibleTo: visibleTo ?? [], accountId: ctx.accountId, createdBy: ctx.userId })
      .returning({ id: reports.id })
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'report_created',
      entityType: 'report',
      entityId: row.id,
      details: { name: values.name },
    })
    return ok({ id: row.id })
  })
}

export async function deleteReportFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'reports', 'delete')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const gone = await tx
      .delete(reports)
      .where(and(eq(reports.accountId, ctx.accountId), eq(reports.id, id)))
      .returning({ name: reports.name })
    if (!gone.length) return fail('Report non trovato', 'not_found')
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'report_deleted',
      entityType: 'report',
      entityId: id,
      details: { name: gone[0].name },
    })
    return ok(null)
  })
}

/** Runs a report (saved or being built); errors are sentences for the user. */
export async function runReportFor(ctx: ReportCtx, spec: unknown, period?: ReportSpec['period']): Promise<ActionResult<ReportResult>> {
  const denied = requirePermission(ctx, 'reports', 'view')
  if (denied) return denied
  try {
    return ok(await withUserDb(ctx.userId, tx => runReport(tx, ctx.accountId, spec, { role: ctx.role, modules: ctx.modules, period })))
  } catch (e) {
    if (e instanceof ReportError) return fail(e.message, 'invalid')
    throw e
  }
}

export type EntityPerson = { id: string; name: string; detail: string | null }

const NAME = sql<string>`coalesce(nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), ''), ${contacts.email}, ${contacts.phone}, '—')`

/** The people (or companies) behind a number: the first 200 with their names, and the total. */
export async function reportPeopleFor(
  ctx: ReportCtx,
  spec: unknown,
  keys: (string | null)[],
  period?: ReportSpec['period'],
): Promise<ActionResult<{ entity: 'contact' | 'company'; people: EntityPerson[]; total: number }>> {
  const denied = requirePermission(ctx, 'reports', 'view') ?? requirePermission(ctx, 'contacts', 'view')
  if (denied) return denied
  try {
    return ok(
      await withUserDb(ctx.userId, async tx => {
        const { entity, ids } = await reportEntities(tx, ctx.accountId, spec, keys, { role: ctx.role, modules: ctx.modules, period, limit: 100_000 })
        const first = ids.slice(0, 200)
        const people: EntityPerson[] = !first.length
          ? []
          : entity === 'contact'
            ? (
                await tx
                  .select({ id: contacts.id, name: NAME, detail: contacts.email })
                  .from(contacts)
                  .where(and(eq(contacts.accountId, ctx.accountId), inArray(contacts.id, first)))
                  .orderBy(NAME)
              ).map(p => ({ ...p, detail: p.detail ?? null }))
            : await tx
                .select({ id: companies.id, name: companies.name, detail: companies.vatNumber })
                .from(companies)
                .where(and(eq(companies.accountId, ctx.accountId), inArray(companies.id, first)))
                .orderBy(companies.name)
        return { entity, people, total: ids.length }
      }),
    )
  } catch (e) {
    if (e instanceof ReportError) return fail(e.message, 'invalid')
    throw e
  }
}

/** "Crea un segmento con queste persone" from a number of a report (a static segment, as in the results of tappa 5). */
export async function segmentFromReportFor(
  ctx: ReportCtx,
  spec: unknown,
  keys: (string | null)[],
  name: string,
  period?: ReportSpec['period'],
): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'reports', 'view') ?? requirePermission(ctx, 'segments', 'edit')
  if (denied) return denied
  try {
    const { entity, ids } = await withUserDb(ctx.userId, tx =>
      reportEntities(tx, ctx.accountId, spec, keys, { role: ctx.role, modules: ctx.modules, period, limit: 100_000 }),
    )
    return saveSegmentFor(ctx, { name: name.trim() || 'Dal report', objectType: entity, kind: 'static', entityIds: ids })
  } catch (e) {
    if (e instanceof ReportError) return fail(e.message, 'invalid')
    throw e
  }
}

/** True when the role can open the report page at all. */
export const seesReports = (ctx: Pick<ServiceCtx, 'role'>) => can(ctx.role, 'reports', 'view')
