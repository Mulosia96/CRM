import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Plus } from 'lucide-react'
import { CampaignStatusBadge } from '@/components/campaigns/campaign-status'
import { StatCard } from '@/components/dashboard/stat-card'
import { EventForm } from '@/components/events/event-form'
import { EventPeople } from '@/components/events/event-people'
import { QuickAddPerson } from '@/components/events/quick-add-person'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { SeeNumbers } from '@/components/reports/see-numbers'
import { SocialPostsBox } from '@/components/social/posts-box'
import { postsOf } from '@/features/social/service'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { eventReport } from '@/features/events/report'
import { eventCampaigns, eventListChoices, eventPeopleOf, getEvent } from '@/features/events/service'
import { EventLists } from '@/components/events/event-lists'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { formatDate } from '@/lib/format'
import { guard } from '@/lib/guard'
import { formatEuro } from '@/lib/money'
import { DeleteEvent } from './delete-event'

export const metadata = { title: 'Evento' }

const UUID = /^[0-9a-f-]{36}$/i
const NUMBER = (n: number) => n.toLocaleString('it-IT')

/** One event: its numbers, its people (added at the stand too) and the campaigns that announce it. */
export default async function EventPage({ params }: PageProps<'/eventi/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'campaigns')
  const data = await withUserDb(ctx.userId, async tx => {
    const event = await getEvent(tx, ctx.account.id, id)
    if (!event) return null
    return {
      event,
      report: await eventReport(tx, ctx.account.id, id, ctx.role),
      people: await eventPeopleOf(tx, ctx.account.id, id),
      campaigns: await eventCampaigns(tx, ctx.account.id, id),
      choices: can(ctx.role, 'campaigns', 'edit') ? await eventListChoices(tx, ctx.account.id, ctx.role) : { lists: [], segments: [] },
      posts: can(ctx.role, 'social', 'view') ? await postsOf(tx, ctx.account.id, { eventId: id }) : null,
    }
  })
  if (!data) notFound()
  const { event, report, people, campaigns, choices, posts } = data
  const canEdit = can(ctx.role, 'campaigns', 'edit')
  const canAdd = canEdit && can(ctx.role, 'contacts', 'edit')
  const when = event.startsOn === event.endsOn ? formatDate(event.startsOn) : `dal ${formatDate(event.startsOn)} al ${formatDate(event.endsOn)}`

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/eventi', label: 'Tutti gli eventi' }}
        title={event.name}
        description={[when, event.place].filter(Boolean).join(', ')}
        actions={
          <>
            {can(ctx.role, 'reports', 'view') && <SeeNumbers template="eventi" param="evento" value={event.name} />}
            {can(ctx.role, 'campaigns', 'delete') && <DeleteEvent id={event.id} />}
          </>
        }
      />

      <section aria-label="Numeri dell’evento" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Raggiunte" value={NUMBER(report.reached)} />
        <StatCard label="Iscritti" value={NUMBER(report.registered)} />
        <StatCard label="Presenti" value={NUMBER(report.present)} />
        <StatCard label="Clic" value={NUMBER(report.clicked)} />
        {report.sales ? (
          <StatCard label="Vendite generate" value={formatEuro(report.sales.totalCents)} />
        ) : (
          <StatCard label="Invitati" value={NUMBER(report.invited)} />
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel title={`Persone (${NUMBER(people.length)})`}>
          {people.length === 0 ? (
            <EmptyState title="Ancora nessuno." text="Aggiungi le persone che si iscrivono o passano allo stand: le ritrovi anche tra i contatti." />
          ) : (
            <EventPeople eventId={event.id} people={people} canEdit={canEdit} />
          )}
        </Panel>
        {(canAdd || canEdit) && (
          <div className="space-y-4">
            {canAdd && (
              <Panel title="Aggiungi persona">
                <QuickAddPerson eventId={event.id} />
              </Panel>
            )}
            {canEdit && (choices.lists.length > 0 || choices.segments.length > 0) && (
              <Panel title="Liste e segmenti">
                <EventLists
                  eventId={event.id}
                  joinListId={event.joinListId}
                  lists={choices.lists}
                  segments={choices.segments}
                  canInvite
                  canChooseList={can(ctx.role, 'lists', 'edit') && choices.lists.length > 0}
                />
              </Panel>
            )}
          </div>
        )}
      </div>

      <Panel
        title="Campagne dell’evento"
        actions={
          canEdit && (
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/campagne/nuova?evento=${event.id}`} />}>
              <Plus aria-hidden />
              Nuova campagna per l’evento
            </Button>
          )
        }
      >
        {campaigns.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nessuna campagna collegata: annuncia l’evento o ricordalo a chi si è iscritto.</p>
        ) : (
          <ul className="divide-y border-y">
            {campaigns.map(c => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                <Link href={c.status === 'draft' ? `/campagne/${c.id}/modifica` : `/campagne/${c.id}`} className="min-w-0 flex-1 font-medium hover:underline">
                  {c.name}
                </Link>
                <CampaignStatusBadge status={c.status} scheduledAt={c.scheduledAt} sentAt={c.sentAt} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {posts && <SocialPostsBox posts={posts} newHref={can(ctx.role, 'social', 'edit') ? `/social/nuovo?evento=${event.id}` : undefined} />}

      {canEdit && (
        <Panel title="Dati dell’evento">
          <EventForm
            id={event.id}
            initial={{ name: event.name, type: event.type, startsOn: event.startsOn, endsOn: event.endsOn, place: event.place ?? '', notes: event.notes ?? '' }}
          />
        </Panel>
      )}
      {!canEdit && event.notes && (
        <Panel title="Note">
          <p className="text-sm whitespace-pre-wrap">{event.notes}</p>
        </Panel>
      )}
    </div>
  )
}
