import Link from 'next/link'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { NewDashboardButton } from '@/components/reports/new-dashboard'
import { TemplateButton } from '@/components/reports/template-button'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { sourceOf } from '@/features/reports/catalog'
import { listDashboards } from '@/features/reports/dashboards'
import { listReports } from '@/features/reports/service'
import { sourceVisible } from '@/features/reports/spec'
import { DASHBOARD_TEMPLATES, templateTiles } from '@/features/reports/templates'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Report' }

/** Report e dashboard: the dashboards first, then the saved reports, each one shown only to whom it is shared with. */
export default async function ReportsPage({ searchParams }: PageProps<'/report'>) {
  const ctx = await getAppContext()
  guard(ctx, 'reports')
  const canEdit = can(ctx.role, 'reports', 'edit')
  const { dashboards, reports } = await withUserDb(ctx.userId, async tx => ({
    dashboards: await listDashboards(tx, ctx.account.id),
    reports: await listReports(tx, ctx.account.id),
  }))
  const vctx = { role: ctx.role, modules: ctx.account.modules }
  const templates = canEdit ? DASHBOARD_TEMPLATES.map(t => ({ ...t, count: templateTiles(t, vctx).length })).filter(t => t.count > 0) : []
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        help="/guida/report"
        title="Report e dashboard"
        description="I numeri della tua attività: crea un report con pochi clic e mettilo in una dashboard."
        actions={
          canEdit && (
            <>
              <NewDashboardButton defaultOpen={(await searchParams).nuova === 'dashboard'} />
              <Button nativeButton={false} render={<Link href="/report/nuovo" />}>
                Nuovo report
              </Button>
            </>
          )
        }
      />
      <Panel title="Dashboard">
        {dashboards.length === 0 ? (
          <EmptyState
            title="Ancora nessuna dashboard."
            text={
              canEdit
                ? 'Una dashboard mette insieme più report in una pagina, con un periodo unico.'
                : 'Chi può creare report non ne ha ancora condivisa una con te.'
            }
          />
        ) : (
          <ul className="-mx-4 -mb-4 divide-y border-t">
            {dashboards.map(d => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Link href={`/report/dashboard/${d.id}`} className="min-w-0 flex-1 font-medium hover:underline">
                  {d.name}
                </Link>
                <span className="text-sm text-muted-foreground">{d.tiles === 1 ? '1 riquadro' : `${d.tiles} riquadri`}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {templates.length > 0 && (
        <Panel title="Dashboard pronte">
          <p className="-mt-2 mb-3 text-sm text-muted-foreground">Un clic e hai la dashboard con i suoi report: poi la cambi come vuoi.</p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {templates.map(t => (
              <li key={t.key} className="flex flex-col gap-2 rounded-lg border p-3">
                <div className="flex-1">
                  <p className="font-medium">{t.name}</p>
                  <p className="text-sm text-muted-foreground">{t.description}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{t.count === 1 ? '1 riquadro' : `${t.count} riquadri`}</p>
                </div>
                <TemplateButton templateKey={t.key} name={t.name} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="Report salvati">
        {reports.length === 0 ? (
          <EmptyState
            title="Ancora nessun report salvato."
            text={canEdit ? 'Scegli cosa contare (persone, vendite, email…) e come dividerlo: l’anteprima si aggiorna subito.' : undefined}
            action={
              canEdit && (
                <Button nativeButton={false} render={<Link href="/report/nuovo" />}>
                  Nuovo report
                </Button>
              )
            }
          />
        ) : (
          <ul className="-mx-4 -mb-4 divide-y border-t">
            {reports.map(r => {
              const source = sourceOf(r.spec.source)
              const visible = !!source && sourceVisible(source, vctx)
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`/report/${r.id}`} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                    {r.description && <p className="truncate text-sm text-muted-foreground">{r.description}</p>}
                  </div>
                  <span className="text-sm text-muted-foreground">{visible ? source!.label : 'Dati che il tuo ruolo non vede'}</span>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
    </div>
  )
}
