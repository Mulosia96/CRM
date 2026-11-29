import 'server-only'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { fitGrain, usesTime, type Tile } from '@/features/reports/dashboards'
import { ReportError, runReport } from '@/features/reports/run'
import { sourceOf } from '@/features/reports/catalog'
import { sourceVisible, type PeriodPreset } from '@/features/reports/spec'
import type { AppContext } from '@/lib/context'
import { TileChart } from './tile-chart'

/** Pixel height of bar and line charts for a tile `rows` tall: rows of 10rem with 1rem gaps, less the title, the hint and the table button. */
export const chartHeight = (rows: number) => Math.max(120, rows * 176 - 164)

/** The content of one tile, loaded on its own inside a Suspense so a slow report does not hold the page. */
/** `period` null: the report keeps its own period (the start page has its own periods for its fixed tiles). */
export async function DashboardTileBody({ tile, period, ctx }: { tile: Tile; period: PeriodPreset | null; ctx: AppContext }) {
  if (!tile.report) return <p className="text-sm text-muted-foreground">Non hai accesso a questi dati.</p>
  const { name } = tile.report
  const source = sourceOf(tile.report.spec.source)
  if (!source || !sourceVisible(source, { role: ctx.role, modules: ctx.account.modules }))
    return <p className="text-sm text-muted-foreground">Non hai accesso a questi dati.</p>
  const timed = period !== null && usesTime(tile.report.spec)
  const spec = timed ? fitGrain(tile.report.spec, period) : tile.report.spec
  let result
  try {
    result = await withUserDb(ctx.userId, tx =>
      runReport(tx, ctx.account.id, spec, { role: ctx.role, modules: ctx.account.modules, period: timed ? { preset: period } : undefined }),
    )
  } catch (e) {
    if (!(e instanceof ReportError)) throw e
    return <p className="text-sm text-muted-foreground">{e.message}</p>
  }
  return (
    <TileChart
      result={result}
      spec={spec}
      title={tile.title ?? name}
      height={chartHeight(tile.height)}
      period={timed ? period : undefined}
      canMakeSegment={can(ctx.role, 'segments', 'edit')}
      canExport={can(ctx.role, 'reports', 'export')}
    />
  )
}
