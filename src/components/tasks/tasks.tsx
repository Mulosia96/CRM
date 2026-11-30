'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { ArrowLeft, ArrowRight, Flag } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { createTask, deleteTask, moveTask, updateTask } from '@/features/tasks/actions'
import { cn } from '@/lib/utils'

// Attività del team (plan tappa 10, Task 5): the list, the columns (da fare, in corso, fatta) and the form.
// Used on the page Attività, in Inizio and on the pages of a person, a company and a deal.

export type TaskStatusKey = 'todo' | 'doing' | 'done'
export type TaskPriorityKey = 'low' | 'normal' | 'high'
export const STATUSES: { key: TaskStatusKey; label: string }[] = [
  { key: 'todo', label: 'Da fare' },
  { key: 'doing', label: 'In corso' },
  { key: 'done', label: 'Fatta' },
]
const PRIORITY: Record<TaskPriorityKey, string> = { low: 'Bassa', normal: 'Normale', high: 'Alta' }

export type TaskLink = { contactId?: string; companyId?: string; dealId?: string; campaignId?: string }

export type TaskItem = {
  id: string
  title: string
  description: string | null
  assignedUserId: string | null
  /** Who has it, when it is not me: their email. */
  assignee: string | null
  dueOn: string | null
  dueTime: string | null
  priority: TaskPriorityKey
  status: TaskStatusKey
  about: string | null
  aboutHref: string | null
  link: TaskLink
  fromAutomation: boolean
  /** Edit and delete with tasks.edit / tasks.delete; move also when it is mine. */
  canEdit: boolean
  canMove: boolean
  canDelete: boolean
}

type Member = { userId: string; email: string }

const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

export function dueText(t: Pick<TaskItem, 'dueOn' | 'dueTime' | 'status'>, today: string): { text: string; late: boolean } | null {
  if (!t.dueOn) return null
  const time = t.dueTime ? ` alle ${t.dueTime}` : ''
  if (t.status !== 'done' && t.dueOn < today) return { text: `In ritardo, era per ${longDay(t.dueOn)}`, late: true }
  if (t.dueOn === today) return { text: `Oggi${time}`, late: false }
  if (t.dueOn === addDays(today, 1)) return { text: `Domani${time}`, late: false }
  return { text: `${longDay(t.dueOn)}${time}`, late: false }
}

function useRun() {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    startTransition(async () => {
      setError(null)
      const r = await fn()
      if (!r.ok) setError(r.error ?? 'Non è stato possibile')
      else after?.()
      router.refresh()
    })
  return { error, pending, run }
}

function TaskMeta({ t, today, showAbout }: { t: TaskItem; today: string; showAbout: boolean }) {
  const due = dueText(t, today)
  const parts: React.ReactNode[] = []
  if (due)
    parts.push(
      <span key="due" className={cn(due.late && 'font-medium text-destructive')}>
        {due.text}
      </span>,
    )
  if (t.assignee) parts.push(<span key="who">per {t.assignee}</span>)
  if (!t.assignedUserId) parts.push(<span key="who">di nessuno</span>)
  if (showAbout && t.about)
    parts.push(
      t.aboutHref ? (
        <Link key="about" href={t.aboutHref} className="underline">
          {t.about}
        </Link>
      ) : (
        <span key="about">{t.about}</span>
      ),
    )
  if (t.fromAutomation) parts.push(<span key="auto">da un’automazione</span>)
  if (parts.length === 0) return null
  return (
    <p className="text-muted-foreground">
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && ' · '}
          {p}
        </span>
      ))}
    </p>
  )
}

function PriorityBadge({ p }: { p: TaskPriorityKey }) {
  if (p === 'normal') return null
  return (
    <Badge variant={p === 'high' ? 'destructive' : 'secondary'} className="gap-1">
      <Flag aria-hidden className="size-3" />
      Priorità {PRIORITY[p].toLowerCase()}
    </Badge>
  )
}

/** The tasks as a list: state chosen with a select, edit inline, delete. */
export function TaskList({
  items,
  today,
  members,
  meId,
  showAbout = true,
  empty = 'Nessuna attività.',
}: {
  items: TaskItem[]
  today: string
  members: Member[]
  meId: string
  showAbout?: boolean
  empty?: string
}) {
  const id = useId()
  const { error, pending, run } = useRun()
  const [editing, setEditing] = useState<string | null>(null)
  if (items.length === 0) return <p className="py-2 text-sm text-muted-foreground">{empty}</p>
  return (
    <>
      <ul className="divide-y" aria-label="Attività">
        {items.map(t => (
          <li key={t.id} id={`attivita-${t.id}`} className="space-y-2 py-2.5 text-sm">
            <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
              <div className="min-w-0 flex-1">
                <p className={cn('font-medium', t.status === 'done' && 'text-muted-foreground line-through')}>
                  {t.title} <PriorityBadge p={t.priority} />
                </p>
                {t.description && <p className="whitespace-pre-line text-muted-foreground">{t.description}</p>}
                <TaskMeta t={t} today={today} showAbout={showAbout} />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <label htmlFor={`${id}-${t.id}`} className="sr-only">
                  Stato di {t.title}
                </label>
                <select
                  id={`${id}-${t.id}`}
                  className="h-8 rounded-lg border border-input bg-card px-2 text-sm"
                  value={t.status}
                  disabled={!t.canMove || pending}
                  onChange={e => run(() => moveTask(t.id, e.target.value as TaskStatusKey))}
                >
                  {STATUSES.map(s => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
                {t.canEdit && (
                  <Button type="button" size="sm" variant="ghost" aria-expanded={editing === t.id} onClick={() => setEditing(editing === t.id ? null : t.id)}>
                    Modifica<span className="sr-only">: {t.title}</span>
                  </Button>
                )}
                {t.canDelete && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => {
                      if (confirm(`Eliminare l’attività “${t.title}”?`)) run(() => deleteTask(t.id))
                    }}
                  >
                    Elimina<span className="sr-only">: {t.title}</span>
                  </Button>
                )}
              </div>
            </div>
            {editing === t.id && <TaskForm members={members} meId={meId} today={today} initial={t} onDone={() => setEditing(null)} />}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  )
}

/** New task, or the change of one (initial). The link (person, company, deal) comes from the page. */
export function TaskForm({
  link = {},
  members,
  meId,
  today,
  initial,
  onDone,
}: {
  link?: TaskLink
  members: Member[]
  meId: string
  today: string
  initial?: TaskItem
  onDone?: () => void
}) {
  const id = useId()
  const { error, pending, run } = useRun()
  const [title, setTitle] = useState(initial?.title ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [dueOn, setDueOn] = useState(initial ? (initial.dueOn ?? '') : '')
  const [dueTime, setDueTime] = useState(initial?.dueTime ?? '')
  const [assignee, setAssignee] = useState(initial ? (initial.assignedUserId ?? '') : meId)
  const [priority, setPriority] = useState<TaskPriorityKey>(initial?.priority ?? 'normal')
  const quick = [
    ['Oggi', today],
    ['Domani', addDays(today, 1)],
    ['Fra una settimana', addDays(today, 7)],
  ] as const
  return (
    <form
      className="space-y-3 rounded-xl border bg-card p-3"
      aria-label={initial ? `Modifica ${initial.title}` : 'Nuova attività'}
      onSubmit={e => {
        e.preventDefault()
        const input = {
          title,
          description,
          dueOn: dueOn || null,
          dueTime: dueOn ? dueTime : null,
          assignedUserId: assignee || null,
          priority,
          ...(initial ? { status: initial.status, ...initial.link } : link),
        }
        run(
          () => (initial ? updateTask(initial.id, input) : createTask(input)),
          () => {
            if (!initial) {
              setTitle('')
              setDescription('')
            }
            onDone?.()
          },
        )
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-title`}>Cosa c’è da fare</Label>
        <Input
          id={`${id}-title`}
          value={title}
          onChange={e => setTitle(e.target.value)}
          maxLength={200}
          placeholder="Per esempio “Preparare l’offerta per Rossi”"
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-desc`}>Dettagli (facoltativi)</Label>
        <Textarea id={`${id}-desc`} value={description} onChange={e => setDescription(e.target.value)} maxLength={4000} rows={2} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-who`}>Per chi</Label>
          <select id={`${id}-who`} className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm" value={assignee} onChange={e => setAssignee(e.target.value)}>
            <option value="">Nessuno per ora</option>
            {members.map(m => (
              <option key={m.userId} value={m.userId}>
                {m.userId === meId ? 'Me' : m.email}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-due`}>Entro il (facoltativo)</Label>
          <Input id={`${id}-due`} type="date" value={dueOn} onChange={e => setDueOn(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-time`}>Ora (facoltativa)</Label>
          <Input id={`${id}-time`} type="time" value={dueTime} onChange={e => setDueTime(e.target.value)} disabled={!dueOn} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {quick.map(([label, day]) => (
          <Button key={label} type="button" size="sm" variant={dueOn === day ? 'secondary' : 'outline'} aria-pressed={dueOn === day} onClick={() => setDueOn(day)}>
            {label}
          </Button>
        ))}
        <label htmlFor={`${id}-prio`} className="ms-auto text-sm">
          Priorità
        </label>
        <select
          id={`${id}-prio`}
          className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
          value={priority}
          onChange={e => setPriority(e.target.value as TaskPriorityKey)}
        >
          {(Object.keys(PRIORITY) as TaskPriorityKey[]).map(p => (
            <option key={p} value={p}>
              {PRIORITY[p]}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {initial ? 'Salva' : 'Aggiungi l’attività'}
        </Button>
        {onDone && initial && (
          <Button type="button" variant="ghost" onClick={onDone}>
            Annulla
          </Button>
        )}
      </div>
    </form>
  )
}

/** The columns da fare, in corso, fatta: drag a card, or use the arrows (also from the keyboard). */
export function TaskBoard({ items, today }: { items: TaskItem[]; today: string }) {
  const router = useRouter()
  const dndId = useId()
  const [cards, setCards] = useState(items)
  const [status, setStatus] = useState('')
  const [pending, startTransition] = useTransition()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const [seen, setSeen] = useState(items)
  if (seen !== items) {
    setSeen(items)
    setCards(items)
  }

  const move = (t: TaskItem, to: TaskStatusKey) => {
    if (t.status === to || !t.canMove) return
    const before = cards
    setCards(cards.map(c => (c.id === t.id ? { ...c, status: to } : c)))
    startTransition(async () => {
      const r = await moveTask(t.id, to)
      if (r.ok) {
        setStatus(`${t.title}: spostata in “${STATUSES.find(s => s.key === to)!.label}”.`)
        router.refresh()
      } else {
        setCards(before)
        setStatus(r.error)
      }
    })
  }
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over) return
    const t = cards.find(c => c.id === e.active.id)
    if (t) move(t, e.over.id as TaskStatusKey)
  }

  return (
    <>
      <DndContext id={dndId} sensors={sensors} onDragEnd={onDragEnd}>
        <div className="grid gap-3 md:grid-cols-3">
          {STATUSES.map((s, i) => (
            <Column key={s.key} id={s.key} label={s.label} count={cards.filter(c => c.status === s.key).length}>
              {cards
                .filter(c => c.status === s.key)
                .map(c => (
                  <Card
                    key={c.id}
                    t={c}
                    today={today}
                    pending={pending}
                    prev={i > 0 ? STATUSES[i - 1] : null}
                    next={i < STATUSES.length - 1 ? STATUSES[i + 1] : null}
                    onMove={to => move(c, to)}
                  />
                ))}
            </Column>
          ))}
        </div>
      </DndContext>
      <p role="status" className="sr-only">
        {status}
      </p>
    </>
  )
}

function Column({ id, label, count, children }: { id: TaskStatusKey; label: string; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  const headingId = useId()
  return (
    <section ref={setNodeRef} aria-labelledby={headingId} className={cn('space-y-2 rounded-xl border bg-muted/40 p-2', isOver && 'ring-2 ring-ring')}>
      <header className="flex items-baseline justify-between gap-2 px-1">
        <h2 id={headingId} className="text-sm font-semibold">
          {label}
        </h2>
        <p className="text-xs text-muted-foreground tabular-nums">{count}</p>
      </header>
      <ul className="min-h-12 space-y-2" aria-label={`Attività ${label.toLowerCase()}`}>
        {children}
      </ul>
    </section>
  )
}

function Card({
  t,
  today,
  pending,
  prev,
  next,
  onMove,
}: {
  t: TaskItem
  today: string
  pending: boolean
  prev: { key: TaskStatusKey; label: string } | null
  next: { key: TaskStatusKey; label: string } | null
  onMove: (to: TaskStatusKey) => void
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: t.id, disabled: !t.canMove })
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined
  return (
    <li ref={setNodeRef} style={style} className={cn('rounded-lg border bg-card p-2 text-sm shadow-xs', isDragging && 'z-10 opacity-80 shadow-md')}>
      <div {...listeners} {...attributes} tabIndex={-1} role="presentation" className={cn(t.canMove && 'cursor-grab')}>
        <p className={cn('font-medium', t.status === 'done' && 'text-muted-foreground line-through')}>{t.title}</p>
        <PriorityBadge p={t.priority} />
        <TaskMeta t={t} today={today} showAbout />
      </div>
      {t.canMove && (
        <div className="mt-1 flex justify-between gap-1">
          {prev ? (
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => onMove(prev.key)}>
              <ArrowLeft aria-hidden />
              <span className="sr-only">
                Sposta {t.title} in {prev.label}
              </span>
              <span aria-hidden>{prev.label}</span>
            </Button>
          ) : (
            <span />
          )}
          {next && (
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => onMove(next.key)}>
              <span className="sr-only">
                Sposta {t.title} in {next.label}
              </span>
              <span aria-hidden>{next.label}</span>
              <ArrowRight aria-hidden />
            </Button>
          )}
        </div>
      )}
    </li>
  )
}
