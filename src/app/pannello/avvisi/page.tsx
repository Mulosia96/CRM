import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { alerts } from '@/features/admin/service'
import { openTicketsCount } from '@/features/support/tickets'
import { date, ofLimit } from '../labels'

export const metadata = { title: 'Avvisi' }

function AccountLink({ id, name }: { id: string; name: string }) {
  return (
    <Link href={`/pannello/account/${id}`} className="font-medium text-primary underline-offset-4 hover:underline">
      {name}
    </Link>
  )
}

/** What needs Simone now. */
export default async function PanelAlertsPage() {
  const a = await alerts()
  const open = await openTicketsCount()
  const empty = <p className="text-sm text-muted-foreground">Niente da segnalare.</p>
  return (
    <>
      <PageHeader title="Avvisi" description="Segnalazioni aperte, pagamenti non riusciti, invii sospesi per spam e account vicini ai limiti." />
      <Panel title={`Segnalazioni aperte (${open})`}>
        {open === 0 ? (
          empty
        ) : (
          <Link href="/pannello/segnalazioni" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
            Apri le segnalazioni
          </Link>
        )}
      </Panel>
      <Panel title={`Pagamenti non riusciti (${a.pastDue.length})`}>
        {a.pastDue.length === 0 ? (
          empty
        ) : (
          <ul className="divide-y text-sm">
            {a.pastDue.map(r => (
              <li key={r.id} className="py-2">
                <AccountLink id={r.id} name={r.name} /> · {r.ownerEmail ?? '—'}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={`Invii sospesi per spam (${a.suspendedSends.length})`}>
        {a.suspendedSends.length === 0 ? (
          empty
        ) : (
          <ul className="divide-y text-sm">
            {a.suspendedSends.map(r => (
              <li key={r.accountId} className="py-2">
                <AccountLink id={r.accountId} name={r.name} /> · dal {date(r.at)}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={`Vicini ai limiti (${a.nearLimits.length})`}>
        {a.nearLimits.length === 0 ? (
          empty
        ) : (
          <ul className="divide-y text-sm">
            {a.nearLimits.map(r => (
              <li key={r.id} className="py-2">
                <AccountLink id={r.id} name={r.name} /> · contatti {ofLimit(r.contacts, r.limits.contacts)} · email{' '}
                {ofLimit(r.emailsMonth, r.limits.emailsMonth)}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  )
}
