import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { withUserDb } from '@/db/client'
import { accountCatalog, sourcesWithData } from '@/features/reports/run'
import { DASHBOARD_TEMPLATES, TEMPLATE_GROUPS, templateTiles } from '@/features/reports/templates'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Report pronti' }

/**
 * Report pronti (plan tappa 12, Task 3): every ready-made dashboard the role can see, by part of the CRM.
 * Each one opens already filled with the data of the account; it is saved only with "Tienila" (choice 1A).
 */
export default async function ReadyReportsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'reports')
  const { templates, withData } = await withUserDb(ctx.userId, async tx => {
    const vctx = { role: ctx.role, modules: ctx.account.modules, catalog: await accountCatalog(tx, ctx.account.id) }
    const templates = DASHBOARD_TEMPLATES.map(t => ({ ...t, count: templateTiles(t, vctx).length })).filter(t => t.count > 0)
    const withData = await sourcesWithData(
      tx,
      ctx.account.id,
      templates.map(t => t.data.source),
      ctx.account.modules,
    )
    return { templates, withData }
  })
  const groups = TEMPLATE_GROUPS.map(g => ({ ...g, templates: templates.filter(t => t.group === g.key) })).filter(g => g.templates.length > 0)

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/report', label: 'Report e dashboard' }}
        help="/guida/report"
        title="Report pronti"
        description="I numeri di ogni parte del CRM, già fatti e già riempiti con i tuoi dati. Aprili per guardarli; se ti servono spesso, tienili tra le tue dashboard."
      />
      {groups.length === 0 ? (
        <Panel title="Report pronti">
          <p className="text-sm text-muted-foreground">Il tuo ruolo non vede dati da analizzare, o le parti del CRM che li hanno sono spente.</p>
        </Panel>
      ) : (
        groups.map(g => (
          <Panel key={g.key} title={g.label}>
            <ul className="grid gap-3 sm:grid-cols-2">
              {g.templates.map(t => {
                const empty = !withData.has(t.data.source)
                return (
                  <li key={t.key} className="flex flex-col gap-2 rounded-lg border p-3">
                    <div className="flex-1">
                      <Link href={`/report/pronti/${t.key}`} className="font-medium hover:underline">
                        {t.name}
                      </Link>
                      <p className="text-sm text-muted-foreground">{t.description}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t.count === 1 ? '1 riquadro' : `${t.count} riquadri`}
                        {empty && ` · Ancora senza dati: ${t.data.empty.charAt(0).toLowerCase()}${t.data.empty.slice(1)}`}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>
          </Panel>
        ))
      )}
    </div>
  )
}
