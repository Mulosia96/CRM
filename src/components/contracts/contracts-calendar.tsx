import Link from 'next/link'
import { addMonths } from '@/features/contracts/dates'
import type { ContractRow } from '@/features/contracts/service'
import { cn } from '@/lib/utils'

type Item = { id: string; title: string; kind: 'end' | 'notice' }
const WEEKDAYS = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom']

/** The month of the contracts: on each day the ends and the last days to send the cancellation. */
export function ContractsCalendar({ rows, month, today, hrefFor }: { rows: ContractRow[]; month: string; today: string; hrefFor: (month: string) => string }) {
  const first = `${month}-01`
  const byDay = new Map<string, Item[]>()
  const add = (day: string | null, item: Item) => {
    if (!day || !day.startsWith(month)) return
    byDay.set(day, [...(byDay.get(day) ?? []), item])
  }
  for (const r of rows) {
    if (r.status !== 'active') continue
    add(r.endsOn, { id: r.id, title: r.title, kind: 'end' })
    add(r.noticeDeadline, { id: r.id, title: r.title, kind: 'notice' })
  }
  const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
  while (cells.length % 7) cells.push(null)
  const label = new Date(`${first}T12:00:00Z`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const prev = addMonths(first, -1).slice(0, 7)
  const next = addMonths(first, 1).slice(0, 7)
  const count = [...byDay.values()].reduce((a, l) => a + l.length, 0)

  return (
    <section aria-labelledby="ct-cal-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ct-cal-title" className="font-semibold capitalize">
          {label}
        </h2>
        <nav aria-label="Mesi" className="flex gap-1 text-sm">
          <Link href={hrefFor(prev)} className="rounded-md border bg-card px-2 py-1">
            ← Mese prima
          </Link>
          <Link href={hrefFor(today.slice(0, 7))} className="rounded-md border bg-card px-2 py-1">
            Oggi
          </Link>
          <Link href={hrefFor(next)} className="rounded-md border bg-card px-2 py-1">
            Mese dopo →
          </Link>
        </nav>
      </div>
      <p className="text-sm text-muted-foreground">
        {count === 0
          ? 'Nessuna scadenza in questo mese.'
          : 'Le date di fine dei contratti attivi e, per quelli col rinnovo tacito, l’ultimo giorno per mandare la disdetta.'}
      </p>
      <div className="hidden grid-cols-7 gap-1 text-center text-xs text-muted-foreground sm:grid" aria-hidden>
        {WEEKDAYS.map(d => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <ol className="grid gap-1 sm:grid-cols-7">
        {cells.map((day, i) =>
          day ? (
            <li
              key={day}
              className={cn('min-h-20 rounded-lg border bg-card p-1.5 text-sm', !byDay.has(day) && 'hidden sm:block', day === today && 'border-primary')}
            >
              <span className="text-xs text-muted-foreground">
                <span className="sm:hidden">{new Date(`${day}T12:00:00Z`).toLocaleDateString('it-IT', { weekday: 'long', timeZone: 'UTC' })} </span>
                {Number(day.slice(8))}
              </span>
              {byDay.has(day) && (
                <ul className="mt-1 space-y-1">
                  {byDay.get(day)!.map(it => (
                    <li key={`${it.id}-${it.kind}`}>
                      <Link href={`/contratti/${it.id}`} className="block rounded bg-muted px-1 py-0.5 text-xs hover:underline">
                        <span className="font-medium">{it.kind === 'end' ? 'Finisce' : 'Ultimo giorno per la disdetta'}:</span> {it.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ) : (
            <li key={`empty-${i}`} className="hidden sm:block" aria-hidden />
          ),
        )}
      </ol>
    </section>
  )
}
