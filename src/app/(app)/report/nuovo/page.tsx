import { PageHeader } from '@/components/layout/page-header'
import { ReportBuilder } from '@/components/reports/report-builder'
import { defaultSpec } from '@/features/reports/spec'
import { withUserDb } from '@/db/client'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { builderData } from '../builder-data'

export const metadata = { title: 'Nuovo report' }

/** A new report: starts from the first data the role can see, counted month by month. */
export default async function NewReportPage({ searchParams }: PageProps<'/report/nuovo'>) {
  const ctx = await getAppContext()
  guard(ctx, 'reports', 'edit')
  const sp = await searchParams
  const data = await withUserDb(ctx.userId, tx => builderData(tx, ctx))
  const source = data.catalog.find(s => s.key === sp.dati) ?? data.catalog[0]
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/report', label: 'Tutti i report' }}
        title="Nuovo report"
        description="Scegli cosa analizzare e come: l’anteprima si aggiorna subito."
      />
      {source ? (
        <ReportBuilder
          {...data}
          addTo={typeof sp.dashboard === 'string' && /^[0-9a-f-]{36}$/i.test(sp.dashboard) ? sp.dashboard : undefined}
          initial={{ id: null, name: '', description: null, spec: defaultSpec(source), visibleTo: [] }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Il tuo ruolo non vede dati da analizzare.</p>
      )}
    </div>
  )
}
