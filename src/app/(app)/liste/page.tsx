import Link from 'next/link'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { Badge } from '@/components/ui/badge'
import { withUserDb } from '@/db/client'
import { listMailingLists } from '@/features/mailing-lists/service'
import { can } from '@/features/members/permissions'
import { listSegments } from '@/features/segments/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { NewList } from './new-list'

export const metadata = { title: 'Mailing list' }

export default async function MailingListsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'lists')
  const canEdit = can(ctx.role, 'lists', 'edit')
  const { lists, segments } = await withUserDb(ctx.userId, async tx => ({
    lists: await listMailingLists(tx, ctx.account.id),
    segments: canEdit && can(ctx.role, 'segments', 'view') ? await listSegments(tx, ctx.account.id, 'contact') : [],
  }))
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader
        help="/guida/email"
        title="Mailing list"
        description="Gli elenchi a cui le persone sono iscritte, per esempio “Newsletter” o “Offerte”. Diversi dai segmenti, che si calcolano dai filtri."
        actions={canEdit && <NewList segments={segments.map(s => ({ id: s.id, name: s.name }))} />}
      />
      <Panel className="p-0">
        {lists.length === 0 ? (
          <EmptyState title="Ancora nessuna mailing list." text="Crea la prima lista: vuota, oppure partendo da un segmento di persone." />
        ) : (
          <ul className="divide-y">
            {lists.map(l => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Link href={`/liste/${l.id}`} className="min-w-0 flex-1 font-medium hover:underline">
                  {l.name}
                </Link>
                {l.segmentName && <Badge variant="secondary">Collegata a {l.segmentName}</Badge>}
                <span className="text-sm text-muted-foreground tabular-nums">{l.subscribed === 1 ? '1 iscritto' : `${l.subscribed} iscritti`}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
