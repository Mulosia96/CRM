import 'server-only'
import { withUserDb } from '@/db/client'
import { recordAudit } from '@/features/audit/record'
import { toXlsxSheets, type Sheet } from '@/features/export/xlsx'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { fitGrain, getDashboard, usesTime } from './dashboards'
import { ReportError, runReport } from './run'
import type { ReportCtx } from './service'
import { reportSheet } from './sheet'
import { validateSpec, type PeriodPreset, type ReportSpec } from './spec'

// Excel exports of a report and of a dashboard (plan tappa 6, Task 12), recorded like the other exports.

export const MAX_EXPORT_ROWS = 100_000
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

type File = { bytes: Uint8Array; filename: string; contentType: string }

const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date())
const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'report'

/** A report as it is on screen (saved or not), with all its groups. */
export async function exportReportFor(ctx: ReportCtx, input: unknown, name: string): Promise<ActionResult<File>> {
  const denied = requirePermission(ctx, 'reports', 'export')
  if (denied) return denied
  const checked = validateSpec(input, {})
  if (!checked.ok) return fail(checked.error, 'invalid')
  const title = name.trim().slice(0, 120) || 'Report'
  try {
    return await withUserDb(ctx.userId, async tx => {
      const r = await runReport(tx, ctx.accountId, checked.spec, { role: ctx.role, modules: ctx.modules, limit: MAX_EXPORT_ROWS })
      await recordAudit(tx, {
        accountId: ctx.accountId,
        actorUserId: ctx.userId,
        action: 'export',
        details: { object: 'report', name: title, format: 'xlsx', rows: r.rows.length },
      })
      const bytes = await toXlsxSheets([reportSheet(title, checked.spec, r)])
      return ok({ bytes, filename: `${slug(title)}-${today()}.xlsx`, contentType: XLSX })
    })
  } catch (e) {
    if (e instanceof ReportError) return fail(e.message, 'invalid')
    throw e
  }
}

/** A whole dashboard: one sheet per tile with a report the user can see, in the period of the page. */
export async function exportDashboardFor(ctx: ReportCtx, id: string, period?: PeriodPreset): Promise<ActionResult<File>> {
  const denied = requirePermission(ctx, 'reports', 'export')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const d = await getDashboard(tx, ctx.accountId, id)
    if (!d) return fail('Dashboard non trovata', 'not_found')
    const p = period ?? d.period
    const sheets: Sheet[] = []
    for (const t of d.tiles) {
      if (!t.report) continue
      const timed = d.kind === 'custom' && usesTime(t.report.spec)
      const spec: ReportSpec = timed ? fitGrain(t.report.spec, p) : t.report.spec
      try {
        const r = await runReport(tx, ctx.accountId, spec, {
          role: ctx.role,
          modules: ctx.modules,
          period: timed ? { preset: p } : undefined,
          limit: MAX_EXPORT_ROWS,
        })
        sheets.push(reportSheet(t.title ?? t.report.name, spec, r))
      } catch (e) {
        // A tile the role cannot read is left out, as on screen.
        if (!(e instanceof ReportError)) throw e
      }
    }
    if (!sheets.length) return fail('In questa dashboard non ci sono report da esportare', 'invalid')
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'export',
      details: { object: 'dashboard', name: d.name, format: 'xlsx', sheets: sheets.length },
    })
    return ok({ bytes: await toXlsxSheets(sheets), filename: `${slug(d.name)}-${today()}.xlsx`, contentType: XLSX })
  })
}
