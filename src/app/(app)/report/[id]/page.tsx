import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { ReportBuilder } from '@/components/reports/report-builder'
import { withUserDb } from '@/db/client'
import { getReport } from '@/features/reports/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { builderData } from '../builder-data'

export const metadata = { title: 'Report' }

const UUID = /^[0-9a-f-]{36}$/i

/** A saved report: who can edit changes and saves it; who can only look changes the view for themselves. */
export default async function ReportPage({ params }: PageProps<'/report/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'reports')
  const found = await withUserDb(ctx.userId, async tx => {
    const report = await getReport(tx, ctx.account.id, id)
    return report ? { report, data: await builderData(tx, ctx) } : null
  })
  if (!found) notFound()
  const { report, data } = found
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/report', label: 'Tutti i report' }} title={report.name} description={report.description ?? undefined} />
      {data.catalog.some(s => s.key === report.spec.source) ? (
        <ReportBuilder
          {...data}
          initial={{ id: report.id, name: report.name, description: report.description, spec: report.spec, visibleTo: report.visibleTo }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Questo report usa dati che il tuo ruolo non vede.</p>
      )}
    </div>
  )
}
