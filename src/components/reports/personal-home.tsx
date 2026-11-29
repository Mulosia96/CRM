import 'server-only'
import { Suspense } from 'react'
import { HomeKpis, HomeWeekly, weeklyTitle } from '@/components/dashboard/home-blocks'
import { TodayBlock } from '@/components/dashboard/today-block'
import type { TodoItem } from '@/components/dashboard/todo-list'
import type { ReminderItem } from '@/components/sales/reminders'
import { withUserDb } from '@/db/client'
import type { HomeStats, Period } from '@/features/home/stats'
import { MAX_TILES, type Builtin, type Dashboard } from '@/features/reports/dashboards'
import { listReports } from '@/features/reports/service'
import type { AppContext } from '@/lib/context'
import { AddTileButton } from './dashboard-controls'
import { DashboardGrid, type GridTile } from './dashboard-grid'
import { DashboardTileBody } from './dashboard-tile'
import { ResetHomeButton } from './home-controls'

const BUILTIN_TITLE: Record<Builtin, (s: HomeStats) => string> = {
  todo: () => 'Da fare oggi',
  kpis: () => 'Numeri principali',
  weekly: weeklyTitle,
}

/**
 * The personal start page (plan tappa 6, Task 11): the usual pieces as tiles, "Da fare oggi" always first,
 * plus the saved reports the user adds. The period switch above applies to the usual pieces; reports keep their own.
 */
export async function PersonalHome({
  home,
  ctx,
  stats,
  todo,
  reminders,
  today,
  period,
}: {
  home: Dashboard
  ctx: AppContext
  stats: HomeStats
  todo: TodoItem[]
  reminders: ReminderItem[]
  today: string
  period: Period
}) {
  const reports = await withUserDb(ctx.userId, tx => listReports(tx, ctx.account.id))
  const tiles: GridTile[] = home.tiles.map(t => ({
    id: t.id,
    width: t.width,
    height: t.height,
    title: t.builtin ? BUILTIN_TITLE[t.builtin](stats) : (t.title ?? t.report?.name ?? 'Riquadro'),
    reportId: t.report?.id ?? null,
    timed: true,
    fixed: t.builtin === 'todo',
  }))
  const bodies = Object.fromEntries(
    home.tiles.map(t => [
      t.id,
      t.builtin === 'todo' ? (
        <TodayBlock reminders={reminders} today={today} todo={todo} />
      ) : t.builtin === 'kpis' ? (
        <div className="@container">
          <HomeKpis
            s={stats}
            period={period}
            className="grid grid-cols-2 gap-x-6 gap-y-3 @2xl:grid-cols-4 [&>[role=group]]:border-0 [&>[role=group]]:bg-transparent [&>[role=group]]:p-0"
          />
        </div>
      ) : t.builtin === 'weekly' ? (
        <HomeWeekly s={stats} />
      ) : (
        <Suspense key={t.id} fallback={<p className="text-sm text-muted-foreground">Carico…</p>}>
          <DashboardTileBody tile={t} period={null} ctx={ctx} />
        </Suspense>
      ),
    ]),
  )
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <AddTileButton dashboardId={home.id} reports={reports.map(r => ({ id: r.id, name: r.name }))} full={home.tiles.length >= MAX_TILES} />
        <ResetHomeButton />
      </div>
      <DashboardGrid dashboardId={home.id} tiles={tiles} bodies={bodies} canEdit />
    </div>
  )
}
