import Link from 'next/link'
import type { EventPersonStatus } from '@/db/schema'
import { formatDate } from '@/lib/format'

const STATUS: Record<EventPersonStatus, string> = { invited: 'Invitato', registered: 'Iscritto', present: 'Presente' }

/** "Eventi" box on a contact page: the events the person takes part in. */
export function EventsBox({ events }: { events: { id: string; name: string; startsOn: string; status: EventPersonStatus }[] }) {
  return (
    <section className="space-y-2">
      <h2 className="font-medium">Eventi{events.length > 0 && ` (${events.length})`}</h2>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
        {events.length === 0 && <li className="p-2 text-muted-foreground">Nessun evento.</li>}
        {events.map(e => (
          <li key={e.id}>
            <Link href={`/eventi/${e.id}`} className="flex justify-between gap-2 p-2 hover:bg-muted/50">
              <span className="min-w-0 truncate">{e.name}</span>
              <span className="shrink-0 text-muted-foreground">
                {STATUS[e.status]}, {formatDate(e.startsOn)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
