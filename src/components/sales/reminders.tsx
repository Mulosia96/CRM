'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import { Check, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createReminder, deleteReminder, postponeReminder, setReminderDone } from '@/features/sales/reminder-actions'
import { cn } from '@/lib/utils'

// Reminders on the page "Promemoria", in "Da fare oggi" and on the pages of a person, a company or a deal (plan tappa 7, Task 7).

export type ReminderItem = {
  id: string
  title: string
  dueOn: string
  dueTime: string | null
  done: boolean
  assignee: string | null
  about: string | null
  aboutHref: string | null
  canDelete: boolean
}

const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

function dueText(r: ReminderItem, today: string): { text: string; late: boolean } {
  const time = r.dueTime ? ` alle ${r.dueTime}` : ''
  if (r.done) return { text: longDay(r.dueOn), late: false }
  if (r.dueOn < today) return { text: `In ritardo, era per ${longDay(r.dueOn)}`, late: true }
  if (r.dueOn === today) return { text: `Oggi${time}`, late: false }
  if (r.dueOn === addDays(today, 1)) return { text: `Domani${time}`, late: false }
  return { text: `${longDay(r.dueOn)}${time}`, late: false }
}

export function ReminderList({
  items,
  today,
  showAbout = true,
  empty = 'Nessun promemoria.',
}: {
  items: ReminderItem[]
  today: string
  showAbout?: boolean
  empty?: string
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(null)
      const r = await fn()
      if (!r.ok) setError(r.error ?? 'Non è stato possibile')
      router.refresh()
    })
  if (items.length === 0) return <p className="py-2 text-sm text-muted-foreground">{empty}</p>
  return (
    <>
      <ul className="divide-y" aria-label="Promemoria">
        {items.map(r => {
          const due = dueText(r, today)
          return (
            <li key={r.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2.5 text-sm">
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                className={cn('mt-0.5 shrink-0 rounded-full', r.done && 'bg-primary text-primary-foreground')}
                aria-label={r.done ? `Segna da fare: ${r.title}` : `Fatto: ${r.title}`}
                aria-pressed={r.done}
                disabled={pending}
                onClick={() => run(() => setReminderDone(r.id, !r.done))}
              >
                {r.done && <Check aria-hidden />}
              </Button>
              <div className="min-w-0 flex-1">
                <p className={cn('font-medium', r.done && 'text-muted-foreground line-through')}>{r.title}</p>
                <p className="text-muted-foreground">
                  <span className={cn(due.late && 'font-medium text-destructive')}>{due.text}</span>
                  {r.assignee && ` · per ${r.assignee}`}
                  {showAbout && r.about && (
                    <>
                      {' · '}
                      {r.aboutHref ? (
                        <Link href={r.aboutHref} className="underline">
                          {r.about}
                        </Link>
                      ) : (
                        r.about
                      )}
                    </>
                  )}
                </p>
              </div>
              <div className="flex gap-1">
                {!r.done && r.dueOn <= today && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => run(() => postponeReminder(r.id))}
                    aria-label={`Sposta a domani: ${r.title}`}
                  >
                    Sposta a domani
                  </Button>
                )}
                {r.canDelete && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    aria-label={`Elimina: ${r.title}`}
                    onClick={() => {
                      if (confirm(`Eliminare il promemoria “${r.title}”?`)) run(() => deleteReminder(r.id))
                    }}
                  >
                    Elimina
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  )
}

export type ReminderLink = { contactId?: string; companyId?: string; dealId?: string }

export function ReminderForm({
  link = {},
  members,
  meId,
  today,
  onDone,
}: {
  link?: ReminderLink
  members: { userId: string; email: string }[]
  meId: string
  today: string
  onDone?: () => void
}) {
  const id = useId()
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [dueOn, setDueOn] = useState(addDays(today, 1))
  const [dueTime, setDueTime] = useState('')
  const [assignee, setAssignee] = useState(meId)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const quick = [
    ['Oggi', today],
    ['Domani', addDays(today, 1)],
    ['Fra una settimana', addDays(today, 7)],
  ] as const
  return (
    <form
      className="space-y-3 rounded-xl border bg-card p-3"
      aria-label="Nuovo promemoria"
      onSubmit={e => {
        e.preventDefault()
        setError(null)
        startTransition(async () => {
          const r = await createReminder({ title, dueOn, dueTime, assignedUserId: assignee || null, ...link })
          if (!r.ok) return setError(r.error)
          setTitle('')
          router.refresh()
          onDone?.()
        })
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-title`}>Cosa c’è da fare</Label>
        <Input
          id={`${id}-title`}
          value={title}
          onChange={e => setTitle(e.target.value)}
          maxLength={200}
          placeholder="Per esempio “Richiamare per il preventivo”"
          required
        />
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Quando</legend>
        <div className="flex flex-wrap items-center gap-2">
          {quick.map(([label, day]) => (
            <Button
              key={label}
              type="button"
              size="sm"
              variant={dueOn === day ? 'default' : 'outline'}
              aria-pressed={dueOn === day}
              onClick={() => setDueOn(day)}
            >
              {label}
            </Button>
          ))}
          <Input type="date" aria-label="Giorno" className="w-auto" value={dueOn} onChange={e => setDueOn(e.target.value)} required />
          <Input type="time" aria-label="Ora (facoltativa)" className="w-auto" value={dueTime} onChange={e => setDueTime(e.target.value)} />
        </div>
      </fieldset>
      {members.length > 1 && (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-who`}>Per chi</Label>
          <select
            id={`${id}-who`}
            className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm"
            value={assignee}
            onChange={e => setAssignee(e.target.value)}
          >
            {members.map(m => (
              <option key={m.userId} value={m.userId}>
                {m.userId === meId ? `Io (${m.email})` : m.email}
              </option>
            ))}
          </select>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          Aggiungi
        </Button>
        {onDone && (
          <Button type="button" size="sm" variant="ghost" onClick={onDone}>
            Annulla
          </Button>
        )}
      </div>
    </form>
  )
}

/** The "Promemoria" box of a person, company or deal: the open ones and a form behind a button. */
export function RemindersBox(props: { items: ReminderItem[]; today: string; link: ReminderLink; members: { userId: string; email: string }[]; meId: string }) {
  const [adding, setAdding] = useState(false)
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">Promemoria{props.items.length > 0 && ` (${props.items.length})`}</h2>
        {!adding && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            Aggiungi un promemoria
          </Button>
        )}
      </div>
      {adding && <ReminderForm link={props.link} members={props.members} meId={props.meId} today={props.today} onDone={() => setAdding(false)} />}
      <div className="rounded-xl border bg-card px-3">
        <ReminderList items={props.items} today={props.today} showAbout={false} />
      </div>
    </section>
  )
}
