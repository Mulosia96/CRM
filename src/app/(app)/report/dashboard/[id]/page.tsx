import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { AddTileButton, DashboardPeriod, DeleteDashboardButton, ShareButton } from '@/components/reports/dashboard-controls'
import { DashboardGrid, type GridTile } from '@/components/reports/dashboard-grid'
import { DashboardTileBody } from '@/components/reports/dashboard-tile'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { getDashboard, MAX_TILES, usesTime } from '@/features/reports/dashboards'
import { listReports, rolesThatSeeReports } from '@/features/reports/service'
import { PERIOD_LABEL, PERIOD_PRESETS, type PeriodPreset } from '@/features/reports/spec'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Dashboard' }

const UUID = /^[0-9a-f-]{36}$/i

/** A dashboard: tiles of saved reports, one period for the whole page; each tile loads on its own. */
export default async function DashboardPage({ params, searchParams }: PageProps<'/report/dashboard/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'reports')
  const canEdit = can(ctx.role, 'reports', 'edit')
  const found = await withUserDb(ctx.userId, async tx => {
    const dashboard = await getDashboard(tx, ctx.account.id, id)
    if (!dashboard) return null
    if (dashboard.kind === 'home') return 'home' as const
    return {
      dashboard,
      reports: canEdit ? (await listReports(tx, ctx.account.id)).map(r => ({ id: r.id, name: r.name })) : [],
      roles: canEdit ? await rolesThatSeeReports(tx, ctx.account.id) : [],
    }
  })
  if (!found) notFound()
  // A report made from "Aggiungi un riquadro" of the start page comes back to the start page.
  if (found === 'home') redirect('/inizio')
  const { dashboard, reports, roles } = found
  const asked = (await searchParams).periodo
  const period: PeriodPreset = PERIOD_PRESETS.includes(asked as PeriodPreset) ? (asked as PeriodPreset) : dashboard.period

  const tiles: GridTile[] = dashboard.tiles.map(t => ({
    id: t.id,
    width: t.width,
    height: t.height,
    title: t.title ?? t.report?.name ?? 'Riquadro',
    reportId: t.report?.id ?? null,
    timed: t.report ? usesTime(t.report.spec) : true,
    fixed: t.builtin === 'todo',
  }))
  const bodies = Object.fromEntries(
    dashboard.tiles.map(t => [
      t.id,
      <Suspense key={`${t.id}-${period}`} fallback={<p className="text-sm text-muted-foreground">Carico…</p>}>
        <DashboardTileBody tile={t} period={period} ctx={ctx} />
      </Suspense>,
    ]),
  )

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/report', label: 'Report e dashboard' }}
        title={dashboard.name}
        description={`${PERIOD_LABEL[period]}, per i riquadri che dipendono dal periodo.`}
        actions={
          <>
            <DashboardPeriod dashboardId={dashboard.id} period={period} canEdit={canEdit} />
            {canEdit && <AddTileButton dashboardId={dashboard.id} reports={reports} full={dashboard.tiles.length >= MAX_TILES} />}
            {can(ctx.role, 'reports', 'export') && dashboard.tiles.some(t => t.report) && (
              <Button variant="outline" nativeButton={false} render={<a href={`/report/dashboard/${dashboard.id}/excel?periodo=${period}`} download />}>
                Scarica in Excel
              </Button>
            )}
            {canEdit && <ShareButton dashboardId={dashboard.id} roles={roles} visibleTo={dashboard.visibleTo} />}
            {can(ctx.role, 'reports', 'delete') && <DeleteDashboardButton dashboardId={dashboard.id} />}
          </>
        }
      />
      {tiles.length === 0 ? (
        <div className="rounded-xl border bg-card">
          <EmptyState
            title="Questa dashboard è vuota"
            text={canEdit ? 'Aggiungi un riquadro con un report salvato, o creane uno nuovo.' : 'Chi può modificare i report non ha ancora aggiunto riquadri.'}
          />
        </div>
      ) : (
        <DashboardGrid
          key={tiles.map(t => `${t.id}:${t.width}:${t.height}`).join()}
          dashboardId={dashboard.id}
          tiles={tiles}
          bodies={bodies}
          canEdit={canEdit}
        />
      )}
    </div>
  )
}
