import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { PageHeader } from '@/components/layout/page-header'
import { DashboardTileBody } from '@/components/reports/dashboard-tile'
import { TemplateButton } from '@/components/reports/template-button'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { usesTime } from '@/features/reports/dashboards'
import { accountCatalog, sourcesWithData } from '@/features/reports/run'
import { PERIOD_LABEL, periodText } from '@/features/reports/spec'
import { askedFocus, DASHBOARD_TEMPLATES, focusTiles, templateTiles } from '@/features/reports/templates'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { cn } from '@/lib/utils'

export const metadata = { title: 'Report pronto' }

const WIDTH_CLASS: Record<number, string> = { 3: 'md:col-span-3', 6: 'md:col-span-6', 9: 'md:col-span-9', 12: 'md:col-span-12' }
const HEIGHT_CLASS: Record<number, string> = { 1: 'md:row-span-1', 2: 'md:row-span-2', 3: 'md:row-span-3', 4: 'md:row-span-4' }

/**
 * One ready-made dashboard, filled with the data of the account and saved nowhere (choice 1A): "Tienila" makes it
 * one of the dashboards. With `?evento=`, `?campagna=`, `?lista=` or `?modulo=` only the tiles about that thing.
 */
export default async function ReadyReportPage({ params, searchParams }: PageProps<'/report/pronti/[key]'>) {
  const { key } = await params
  const template = DASHBOARD_TEMPLATES.find(t => t.key === key)
  if (!template) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'reports')
  const focus = askedFocus(template, await searchParams)
  const { tiles, hasData } = await withUserDb(ctx.userId, async tx => {
    const all = templateTiles(template, { role: ctx.role, modules: ctx.account.modules, catalog: await accountCatalog(tx, ctx.account.id) })
    const tiles = focus ? (focusTiles(all, template, focus.param, focus.value) ?? []) : all
    const hasData = (await sourcesWithData(tx, ctx.account.id, [template.data.source], ctx.account.modules)).size > 0
    return { tiles, hasData }
  })
  if (tiles.length === 0) notFound()
  const title = focus ? `${template.name}: ${focus.value}` : template.name

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/report/pronti', label: 'Report pronti' }}
        title={title}
        description={focus ? `Solo i numeri di questo ${focus.label}. ${template.description}` : template.description}
        actions={can(ctx.role, 'reports', 'edit') && <TemplateButton templateKey={template.key} focus={focus ? { param: focus.param, value: focus.value } : undefined} />}
      />
      {!hasData && (
        <p role="note" className="rounded-lg border bg-muted/40 p-3 text-sm">
          Ancora niente da mostrare. {template.data.empty}
        </p>
      )}
      <ul className="grid grid-cols-1 gap-4 md:auto-rows-[10rem] md:grid-cols-12">
        {tiles.map((t, i) => (
          <li
            key={t.name}
            aria-labelledby={`ready-${i}`}
            className={cn('flex min-h-40 min-w-0 flex-col rounded-xl border bg-card p-4 text-card-foreground', WIDTH_CLASS[t.width], HEIGHT_CLASS[t.height])}
          >
            <div className="mb-2">
              <h2 id={`ready-${i}`} className="truncate font-semibold">
                {t.name}
              </h2>
              <p className="text-xs text-muted-foreground">{usesTime(t.spec) ? (t.spec.period ? periodText(t.spec.period) : PERIOD_LABEL.tutto) : 'Da sempre'}</p>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              <Suspense fallback={<p className="text-sm text-muted-foreground">Carico…</p>}>
                <DashboardTileBody
                  tile={{ id: `${template.key}-${i}`, position: i, width: t.width, height: t.height, title: t.name, builtin: null, report: { id: '', name: t.name, spec: t.spec } }}
                  period={null}
                  ctx={ctx}
                />
              </Suspense>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
