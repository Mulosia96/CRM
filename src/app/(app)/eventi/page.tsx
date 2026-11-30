import Link from 'next/link'
import { CalendarHeart, Plus } from 'lucide-react'
import { OccasionsCalendar } from '@/components/events/occasions-calendar'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { upcomingOccasions } from '@/features/events/occasions'
import { listOccasions } from '@/features/events/own-occasions'
import { listEvents, type EventRow } from '@/features/events/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { formatDate } from '@/lib/format'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Eventi' }

const TYPE = { promo: 'Promozione', live: 'Dal vivo' } as const

function days(e: EventRow): string {
  return e.startsOn === e.endsOn ? formatDate(e.startsOn) : `${formatDate(e.startsOn)} – ${formatDate(e.endsOn)}`
}

function EventList({ rows }: { rows: EventRow[] }) {
  return (
    <ul className="divide-y">
      {rows.map(e => (
        <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <Link href={`/eventi/${e.id}`} className="min-w-0 flex-1 hover:underline">
            <span className="block font-medium">{e.name}</span>
            <span className="block text-sm text-muted-foreground">{[TYPE[e.type], e.place].filter(Boolean).join(', ')}</span>
          </Link>
          <span className="text-sm text-muted-foreground tabular-nums">{days(e)}</span>
        </li>
      ))}
    </ul>
  )
}

/** Promotions and live events, the next ones first (design §5.10). */
export default async function EventsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'campaigns')
  const { next, past, own } = await withUserDb(ctx.userId, async tx => ({
    ...(await listEvents(tx, ctx.account.id)),
    own: await listOccasions(tx, ctx.account.id),
  }))
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date())
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        help="/guida/eventi"
        title="Eventi"
        description="Promozioni e eventi dal vivo, con le persone che partecipano e le campagne che li annunciano."
        actions={
          <>
            {can(ctx.role, 'campaigns', 'edit') && (
              <Button nativeButton={false} render={<Link href="/eventi/nuovo" />}>
                <Plus aria-hidden />
                Nuovo evento
              </Button>
            )}
            <Button variant="outline" nativeButton={false} render={<Link href="/eventi/occasioni" />}>
              <CalendarHeart aria-hidden />
              Ricorrenze
            </Button>
          </>
        }
      />
      <Panel title="Prossimi" className="p-0 [&>div]:px-4 [&>div]:pt-4">
        {next.length === 0 ? (
          <EmptyState
            title="Nessun evento in programma."
            text="Crea un evento per una fiera, una serata o una promozione: ci colleghi le persone e le campagne."
          />
        ) : (
          <EventList rows={next} />
        )}
      </Panel>
      <Panel id="occasioni" title="Occasioni dei prossimi tre mesi" className="scroll-mt-20">
        <OccasionsCalendar
          occasions={upcomingOccasions(own, today, 90)}
          settingsHref={can(ctx.role, 'campaigns', 'edit') ? '/eventi/occasioni' : undefined}
        />
      </Panel>
      {past.length > 0 && (
        <Panel title="Passati" className="p-0 [&>div]:px-4 [&>div]:pt-4">
          <EventList rows={past} />
        </Panel>
      )}
    </div>
  )
}
