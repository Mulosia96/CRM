import Link from 'next/link'
import type { UpcomingOccasion } from '@/features/events/occasions'
import { formatDate } from '@/lib/format'

const MONTH = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const when = (days: number) => (days === 0 ? 'oggi' : days === 1 ? 'domani' : `tra ${days} giorni`)

/** The next occasions, month by month: Italian commercial dates and the recurring dates of the business. */
export function OccasionsCalendar({ occasions, settingsHref }: { occasions: UpcomingOccasion[]; settingsHref?: string }) {
  const months = new Map<string, UpcomingOccasion[]>()
  for (const o of occasions) {
    const key = o.date.slice(0, 7)
    months.set(key, [...(months.get(key) ?? []), o])
  }
  return (
    <div className="space-y-4">
      {[...months].map(([key, list]) => (
        <section key={key} aria-label={MONTH.format(new Date(`${key}-01T00:00:00Z`))}>
          <h3 className="mb-1 text-sm font-medium text-muted-foreground first-letter:uppercase">{MONTH.format(new Date(`${key}-01T00:00:00Z`))}</h3>
          <ul className="divide-y border-y text-sm">
            {list.map(o => (
              <li key={`${o.date}-${o.name}`} className="flex flex-wrap items-center gap-x-3 py-2">
                <span className="w-24 text-muted-foreground tabular-nums">{formatDate(o.date)}</span>
                <span className="min-w-0 flex-1 font-medium">
                  {o.name}
                  {o.own && <span className="ml-2 font-normal text-muted-foreground">(della tua attività)</span>}
                </span>
                <span className="text-muted-foreground">{when(o.daysLeft)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {settingsHref && (
        <p className="text-sm text-muted-foreground">
          Manca una data che conta per te?{' '}
          <Link href={settingsHref} className="font-medium text-foreground underline">
            Aggiungi una ricorrenza
          </Link>
        </p>
      )}
    </div>
  )
}
