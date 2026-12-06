'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { CalendarHeart, PartyPopper, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { SocialChannel } from '@/db/schema/social'
import { movePost } from '@/features/social/actions'
import { occasionPostHref, type CalendarOccasion } from '@/features/social/calendar'
import { STATE_LABEL, type SocialPostState } from '@/features/social/channels'
import { cn } from '@/lib/utils'
import { ChannelBadges, STATE_TONE } from './channel-badge'

// The month or the week of the posts (tappa 16, Task 2): colour per state (always with its word), the channels, the
// events and occasions of the same days for ideas. Dragging a post to another day moves it, with "Annulla".

export type CalendarPost = {
  id: string
  title: string
  day: string
  time: string
  state: SocialPostState
  late: boolean
  channels: SocialChannel[]
  movable: boolean
}
export type CalendarEvent = { id: string; name: string; startsOn: string; endsOn: string }

const WEEKDAYS = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom']
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

export function SocialCalendar({
  cells,
  week,
  today,
  posts: initialPosts,
  events,
  occasions,
  canCreate,
}: {
  /** Days of the grid; null are the empty cells around a month. */
  cells: (string | null)[]
  week: boolean
  today: string
  posts: CalendarPost[]
  events: CalendarEvent[]
  occasions: CalendarOccasion[]
  canCreate: boolean
}) {
  const router = useRouter()
  const [posts, setPosts] = useState(initialPosts)
  const [seen, setSeen] = useState(initialPosts)
  if (seen !== initialPosts) {
    setSeen(initialPosts)
    setPosts(initialPosts)
  }
  const [over, setOver] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ id: string; title: string; before: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function move(id: string, day: string) {
    const p = posts.find(x => x.id === id)
    if (!p || !p.movable || p.day === day) return
    setError(null)
    setPosts(list => list.map(x => (x.id === id ? { ...x, day } : x)))
    start(async () => {
      const r = await movePost(id, day)
      if (!r.ok) {
        setPosts(list => list.map(x => (x.id === id ? { ...x, day: p.day } : x)))
        return setError(r.error)
      }
      setUndo(r.data.before ? { id, title: p.title, before: r.data.before } : null)
      router.refresh()
    })
  }

  function back() {
    if (!undo) return
    const u = undo
    setUndo(null)
    start(async () => {
      const r = await movePost(u.id, u.before)
      if (!r.ok) return setError(r.error)
      router.refresh()
    })
  }

  const byDay = (day: string) => posts.filter(p => p.day === day).sort((a, b) => a.time.localeCompare(b.time))
  const eventsOn = (day: string) => events.filter(e => e.startsOn <= day && e.endsOn >= day)
  const occasionsOn = (day: string) => occasions.filter(o => o.date === day)

  return (
    <div className="space-y-2">
      <div aria-live="polite" className="min-h-0">
        {undo && (
          <p className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2 text-sm">
            “{undo.title}” spostato.
            <Button type="button" size="sm" variant="outline" onClick={back} disabled={pending}>
              Annulla
            </Button>
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="hidden grid-cols-7 gap-1 text-center text-xs text-muted-foreground sm:grid" aria-hidden>
        {WEEKDAYS.map(d => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <ol className="grid gap-1 sm:grid-cols-7">
        {cells.map((day, i) => {
          if (!day) return <li key={`empty-${i}`} className="hidden sm:block" aria-hidden />
          const list = byDay(day)
          const evs = eventsOn(day)
          const occ = occasionsOn(day)
          const empty = list.length === 0 && evs.length === 0 && occ.length === 0
          return (
            <li
              key={day}
              aria-label={weekday(day)}
              data-day={day}
              onDragOver={e => {
                if (!e.dataTransfer.types.includes('text/x-post')) return
                e.preventDefault()
                setOver(day)
              }}
              onDragLeave={() => setOver(o => (o === day ? null : o))}
              onDrop={e => {
                e.preventDefault()
                setOver(null)
                const id = e.dataTransfer.getData('text/x-post')
                if (id) move(id, day)
              }}
              className={cn(
                'group rounded-lg border bg-card p-1.5 text-sm',
                week ? 'min-h-40' : 'min-h-24',
                empty && !week && 'hidden sm:block',
                day === today && 'border-primary',
                over === day && 'ring-2 ring-primary',
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs text-muted-foreground">
                  <span className={week ? '' : 'sm:hidden'}>{weekday(day)}</span>
                  {!week && <span className="hidden sm:inline">{Number(day.slice(8))}</span>}
                </span>
                {canCreate && day >= today && (
                  <Link
                    href={`/social/nuovo?giorno=${day}`}
                    className="rounded p-0.5 text-muted-foreground opacity-60 group-hover:opacity-100 hover:bg-muted focus-visible:opacity-100"
                  >
                    <Plus className="size-3.5" aria-hidden />
                    <span className="sr-only">Nuovo post il {weekday(day)}</span>
                  </Link>
                )}
              </div>
              <ul className="mt-1 space-y-1">
                {occ.map(o => (
                  <li key={o.key} className="flex items-start gap-1 text-xs text-muted-foreground">
                    <PartyPopper className="mt-0.5 size-3 shrink-0" aria-hidden />
                    <span className="min-w-0">
                      {o.name}
                      {canCreate && day >= today && (
                        <>
                          {' '}
                          <Link href={occasionPostHref(o)} className="font-medium text-foreground underline">
                            Prepara un post
                            <span className="sr-only"> per {o.name}</span>
                          </Link>
                        </>
                      )}
                    </span>
                  </li>
                ))}
                {evs.map(e => (
                  <li key={e.id} className="flex items-start gap-1 text-xs">
                    <CalendarHeart className="mt-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden />
                    <Link href={`/eventi/${e.id}`} className="min-w-0 truncate hover:underline">
                      <span className="sr-only">Evento: </span>
                      {e.name}
                    </Link>
                  </li>
                ))}
                {list.map(p => (
                  <li key={p.id}>
                    <Link
                      href={`/social/${p.id}`}
                      draggable={p.movable}
                      onDragStart={e => {
                        e.dataTransfer.setData('text/x-post', p.id)
                        e.dataTransfer.effectAllowed = 'move'
                      }}
                      className={cn('block rounded border px-1 py-0.5 text-xs hover:underline', STATE_TONE[p.state], p.movable && 'cursor-grab')}
                    >
                      <span className="flex items-center justify-between gap-1">
                        <span className="tabular-nums">{p.time}</span>
                        <ChannelBadges channels={p.channels} />
                      </span>
                      <span className="block truncate font-medium">{p.title}</span>
                      <span className="block text-[11px]">{p.late ? 'In ritardo' : STATE_LABEL[p.state]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
      </ol>
      <p className="text-xs text-muted-foreground">
        Trascina un post su un altro giorno per spostarlo (l’ora resta la stessa). Dal telefono, cambia il giorno da “Modifica”.
      </p>
    </div>
  )
}
