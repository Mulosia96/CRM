import Link from 'next/link'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { myTickets, SEVERITY_LABEL, TICKET_STATUS_LABEL } from '@/features/support/tickets'
import { getAppContext } from '@/lib/context'
import { formatDateTime } from '@/lib/format'

export const metadata = { title: 'Le mie segnalazioni' }

export default async function MyTicketsPage() {
  const ctx = await getAppContext()
  const tickets = await myTickets(ctx.userId)
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        title="Le mie segnalazioni"
        description="Quello che hai scritto all’assistenza e le risposte. Ti avvisiamo anche per email."
        actions={
          <Button nativeButton={false} render={<Link href="/assistenza/nuova" />}>
            Scrivi all’assistenza
          </Button>
        }
      />
      {tickets.length === 0 ? (
        <Panel>
          <EmptyState title="Nessuna segnalazione." text="Se qualcosa non va o hai una domanda, scrivici: rispondiamo per email e qui." />
        </Panel>
      ) : (
        tickets.map(t => (
          <Panel
            key={t.id}
            title={`${SEVERITY_LABEL[t.severity]} · ${formatDateTime(t.createdAt)}`}
            actions={<span className="text-sm text-muted-foreground">{TICKET_STATUS_LABEL[t.status]}</span>}
          >
            <p className="whitespace-pre-wrap text-sm">{t.message}</p>
            {t.replies.map((r, i) => (
              <div key={i} className={`mt-3 rounded-lg border p-3 text-sm ${r.author === 'support' ? 'bg-accent' : ''}`}>
                <p className="mb-1 text-xs text-muted-foreground">
                  {r.author === 'support' ? 'Assistenza' : 'Tu'} · {formatDateTime(r.createdAt)}
                </p>
                <p className="whitespace-pre-wrap">{r.body}</p>
              </div>
            ))}
          </Panel>
        ))
      )}
    </div>
  )
}
