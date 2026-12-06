import Link from 'next/link'
import { notFound } from 'next/navigation'
import { StatCard } from '@/components/dashboard/stat-card'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { SeeNumbers } from '@/components/reports/see-numbers'
import { Panel } from '@/components/layout/panel'
import { withUserDb } from '@/db/client'
import { listMailingLists, listMembers, listStats } from '@/features/mailing-lists/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { formatDate } from '@/lib/format'
import { guard } from '@/lib/guard'
import { LinkedTo } from '@/components/links/linked-to'
import { linksOf, usedInLines } from '@/features/links/service'
import { ListActions } from './list-actions'

export const metadata = { title: 'Mailing list' }

const UUID = /^[0-9a-f-]{36}$/i
const STATUS = { subscribed: 'Iscritto', pending: 'Da confermare', unsubscribed: 'Disiscritto' } as const
const SOURCE = { manual: 'A mano', import: 'Import', form: 'Modulo del sito', segment: 'Segmento', automation: 'Automazione', event: 'Evento' } as const

export default async function MailingListPage({ params, searchParams }: PageProps<'/liste/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'lists')
  const page = Math.max(1, Number((await searchParams).pagina) || 1)
  const data = await withUserDb(ctx.userId, async tx => {
    const list = (await listMailingLists(tx, ctx.account.id)).find(l => l.id === id)
    if (!list) return null
    return {
      list,
      stats: await listStats(tx, ctx.account.id, id),
      members: await listMembers(tx, ctx.account.id, id, page),
      links: await linksOf(tx, { accountId: ctx.account.id, role: ctx.role, modules: ctx.account.modules }, 'list', id),
    }
  })
  if (!data) notFound()
  const { list, stats, members, links } = data

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/liste', label: 'Tutte le liste' }}
        title={list.name}
        description={
          list.segmentName ? `Collegata al segmento “${list.segmentName}”: chi entra nel segmento entra anche qui.` : (list.description ?? undefined)
        }
        actions={
          <>
            {can(ctx.role, 'reports', 'view') && <SeeNumbers template="liste" param="lista" value={list.name} />}
            {(can(ctx.role, 'lists', 'edit') || can(ctx.role, 'lists', 'delete')) && (
              <ListActions
                id={list.id}
                name={list.name}
                usedIn={usedInLines(links)}
                canRename={can(ctx.role, 'lists', 'edit')}
                canDelete={can(ctx.role, 'lists', 'delete')}
              />
            )}
          </>
        }
      />
      <section aria-label="Numeri della lista" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Iscritti" value={stats.subscribed.toLocaleString('it-IT')} />
        <StatCard label="Da confermare" value={stats.pending.toLocaleString('it-IT')} />
        <StatCard label="Entrati in 30 giorni" value={stats.joined30d.toLocaleString('it-IT')} />
        <StatCard label="Usciti in 30 giorni" value={stats.left30d.toLocaleString('it-IT')} />
      </section>
      {stats.bySource.length > 0 && (
        <Panel title="Da dove arrivano gli iscritti">
          <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {stats.bySource.map(s => (
              <li key={s.source}>
                {SOURCE[s.source]}: <span className="font-medium tabular-nums">{s.count.toLocaleString('it-IT')}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <LinkedTo groups={links} empty="Nessuna campagna, automazione, evento o modulo usa questa lista." />
      <Panel title="Persone" className="p-0 [&>div]:px-4 [&>div]:pt-4">
        {members.rows.length === 0 ? (
          <EmptyState title="Nessuno nella lista." text="Iscrivi le persone dalla loro scheda, selezionandole nell’elenco dei contatti o con un import." />
        ) : (
          <ul className="divide-y border-t">
            {members.rows.map(m => (
              <li key={m.contactId} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <Link href={`/contatti/${m.contactId}`} className="min-w-0 flex-1 font-medium hover:underline">
                  {m.name}
                </Link>
                <span className="text-muted-foreground">{m.email}</span>
                <span>{STATUS[m.status]}</span>
                <span className="text-muted-foreground">{SOURCE[m.source]}</span>
                <span className="text-muted-foreground tabular-nums">{m.since ? formatDate(m.since) : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
