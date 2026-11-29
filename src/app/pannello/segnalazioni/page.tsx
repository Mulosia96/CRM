import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { listTicketsForAdmin, SEVERITY_LABEL, TICKET_STATUS_LABEL } from '@/features/support/tickets'
import { formatDateTime } from '@/lib/format'

export const metadata = { title: 'Segnalazioni' }

export default async function PanelTicketsPage({ searchParams }: PageProps<'/pannello/segnalazioni'>) {
  const { tutte } = await searchParams
  const rows = await listTicketsForAdmin(tutte === '1' ? undefined : 'open')
  return (
    <>
      <PageHeader title="Segnalazioni" description={tutte === '1' ? 'Tutte le segnalazioni.' : 'Le segnalazioni in attesa di risposta, le più gravi prima.'} />
      <p className="text-sm">
        <Link href={tutte === '1' ? '/pannello/segnalazioni' : '/pannello/segnalazioni?tutte=1'} className="text-primary underline-offset-4 hover:underline">
          {tutte === '1' ? 'Solo quelle aperte' : 'Mostra anche quelle risposte e chiuse'}
        </Link>
      </p>
      <Panel className="p-0">
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Nessuna segnalazione.</p>
        ) : (
          <ul className="divide-y text-sm">
            {rows.map(r => (
              <li key={r.id} className="p-3">
                <Link href={`/pannello/segnalazioni/${r.id}`} className="font-medium text-primary underline-offset-4 hover:underline">
                  {SEVERITY_LABEL[r.severity]} · {r.account_name}
                </Link>
                <p className="truncate text-muted-foreground">
                  {r.email ?? '—'} · {formatDateTime(r.createdAt)} · {TICKET_STATUS_LABEL[r.status]}
                </p>
                <p className="truncate">{r.message}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  )
}
