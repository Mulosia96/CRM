import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { SEVERITY_LABEL, TICKET_STATUS_LABEL, ticketForAdmin } from '@/features/support/tickets'
import { formatDateTime } from '@/lib/format'
import { ReplyForm } from './reply-form'

export const metadata = { title: 'Segnalazione' }

export default async function PanelTicketPage({ params }: PageProps<'/pannello/segnalazioni/[id]'>) {
  const { id } = await params
  const t = await ticketForAdmin(id)
  if (!t) notFound()
  return (
    <>
      <PageHeader
        back={{ href: '/pannello/segnalazioni', label: 'Segnalazioni' }}
        title={`${SEVERITY_LABEL[t.severity]} · ${t.account_name}`}
        description={`${t.email ?? '—'} · ${formatDateTime(t.createdAt)} · ${TICKET_STATUS_LABEL[t.status]}`}
      />
      <Panel>
        <p className="whitespace-pre-wrap text-sm">{t.message}</p>
        <dl className="mt-3 grid gap-1 text-xs text-muted-foreground">
          {t.page && <div>Pagina: {t.page}</div>}
          {t.tech && Object.entries(t.tech).map(([k, v]) => <div key={k}>{`${k}: ${v}`}</div>)}
          <div>
            <Link href={`/pannello/account/${t.account_id}`} className="text-primary underline-offset-4 hover:underline">
              Apri l’account
            </Link>
          </div>
        </dl>
      </Panel>
      {t.replies.map(r => (
        <Panel key={r.id} title={`${r.author === 'support' ? 'Assistenza' : 'Cliente'} · ${formatDateTime(r.createdAt)}`}>
          <p className="whitespace-pre-wrap text-sm">{r.body}</p>
        </Panel>
      ))}
      <ReplyForm id={t.id} />
    </>
  )
}
