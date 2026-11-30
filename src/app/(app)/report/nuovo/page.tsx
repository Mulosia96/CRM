import { PageHeader } from '@/components/layout/page-header'
import { ReportBuilder } from '@/components/reports/report-builder'
import { AskReport } from '@/components/ai/ask-report'
import { defaultSpec, validateSpec, type ReportSpec } from '@/features/reports/spec'
import { assistantStateFor } from '@/features/ai/state'
import { withUserDb } from '@/db/client'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { builderData } from '../builder-data'

export const metadata = { title: 'Nuovo report' }

/** A report proposed by the assistant travels in the address (?ia=…); it is checked again like any other. */
function decodeProposal(raw: unknown): { spec: unknown; understood: string; note: string } | null {
  if (typeof raw !== 'string' || raw.length > 8000) return null
  try {
    const v = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
    return v && typeof v === 'object' && typeof v.understood === 'string' ? { spec: v.spec, understood: v.understood.slice(0, 200), note: String(v.note ?? '').slice(0, 300) } : null
  } catch {
    return null
  }
}

/** A new report: starts from the first data the role can see, counted month by month, or from the assistant. */
export default async function NewReportPage({ searchParams }: PageProps<'/report/nuovo'>) {
  const ctx = await getAppContext()
  guard(ctx, 'reports', 'edit')
  const sp = await searchParams
  const [data, assistant] = await Promise.all([withUserDb(ctx.userId, tx => builderData(tx, ctx)), assistantStateFor({ accountId: ctx.account.id, role: ctx.role })])
  const proposal = decodeProposal(sp.ia)
  const checked = proposal ? validateSpec(proposal.spec, { role: ctx.role, modules: ctx.account.modules, catalog: data.catalog }) : null
  const source = data.catalog.find(s => s.key === sp.dati) ?? data.catalog[0]
  const spec: ReportSpec | null = checked?.ok ? checked.spec : source ? defaultSpec(source) : null
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/report', label: 'Tutti i report' }}
        title="Nuovo report"
        description="Scegli cosa analizzare e come: l’anteprima si aggiorna subito."
      />
      {assistant.show && <AskReport />}
      {proposal && checked?.ok && (
        <div role="status" className="rounded-xl border bg-accent/40 p-3 text-sm">
          <p>
            <span className="font-medium">Ho capito:</span> {proposal.understood}.
          </p>
          {proposal.note && <p className="text-muted-foreground">{proposal.note}</p>}
        </div>
      )}
      {proposal && checked && !checked.ok && (
        <p role="alert" className="text-sm text-destructive">
          Il report proposto non si può aprire: {checked.error.toLowerCase()}.
        </p>
      )}
      {spec ? (
        <ReportBuilder
          key={typeof sp.ia === 'string' ? sp.ia.slice(0, 64) : 'nuovo'}
          {...data}
          addTo={typeof sp.dashboard === 'string' && /^[0-9a-f-]{36}$/i.test(sp.dashboard) ? sp.dashboard : undefined}
          initial={{ id: null, name: checked?.ok ? proposal!.understood.slice(0, 80) : '', description: null, spec, visibleTo: [] }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Il tuo ruolo non vede dati da analizzare.</p>
      )}
    </div>
  )
}
