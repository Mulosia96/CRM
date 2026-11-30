'use client'

import { useState } from 'react'
import { AlarmClock, Bell, Clock, GitBranch, List, ListChecks, Mail, Milestone, Plus, Square, Tag, Trash2, Users } from 'lucide-react'
import { describeStep, type Names } from '@/features/automations/describe'
import { LIMITS, type Step, type StepType } from '@/features/automations/schema'
import type { Place } from '@/features/automations/edit'
import { cn } from '@/lib/utils'
import type { Allowed } from './types'

const ICON: Record<StepType, typeof Mail> = {
  email: Mail,
  wait: Clock,
  branch: GitBranch,
  tag: Tag,
  stage: Milestone,
  list: List,
  notify: Bell,
  reminder: AlarmClock,
  task: ListChecks,
  end: Square,
}
const ADD_LABEL: Record<StepType, string> = {
  email: 'Manda un’email',
  wait: 'Aspetta',
  branch: 'Se… allora…',
  tag: 'Etichetta',
  stage: 'Cambia fase',
  list: 'Lista',
  notify: 'Avvisa un collega',
  reminder: 'Crea un promemoria',
  task: 'Crea un’attività',
  end: 'Fine',
}

export type FlowProps = {
  steps: Step[]
  names: Names
  /** People waiting on each step now. */
  people: Record<string, number>
  /** Problems to fix, by step. */
  errors: Record<string, string[]>
  selected: string | null
  onSelect: (id: string) => void
  onAdd: (at: Place, type: StepType) => void
  onRemove: (id: string) => void
  allowed: Allowed
  editable: boolean
}

const people = (n: number) => (n === 1 ? '1 persona qui' : `${n.toLocaleString('it-IT')} persone qui`)

/** "+" between two steps: opens the choice of what to add there. */
function AddHere({ at, depth, onAdd, allowed, label }: { at: Place; depth: number; onAdd: FlowProps['onAdd']; allowed: Allowed; label: string }) {
  const [open, setOpen] = useState(false)
  const types: StepType[] = ['email', 'wait']
  if (depth < LIMITS.depth) types.push('branch')
  if (allowed.tags) types.push('tag', 'stage')
  if (allowed.lists) types.push('list')
  types.push('notify')
  if (allowed.sales) types.push('reminder')
  if (allowed.tasks) types.push('task')
  types.push('end')
  return (
    <div className="hidden flex-col items-center gap-2 py-1 md:flex">
      <span aria-hidden className="h-3 w-px bg-border" />
      <button
        type="button"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen(!open)}
        className="flex size-7 items-center justify-center rounded-full border bg-card text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Plus className="size-4" aria-hidden />
      </button>
      {open && (
        <div className="flex flex-wrap justify-center gap-1.5 rounded-lg border bg-card p-2">
          {types.map(t => {
            const Icon = ICON[t]
            return (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setOpen(false)
                  onAdd(at, t)
                }}
                className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="size-4" aria-hidden />
                {ADD_LABEL[t]}
              </button>
            )
          })}
        </div>
      )}
      <span aria-hidden className="h-3 w-px bg-border" />
    </div>
  )
}

function Connector() {
  return <span aria-hidden className="mx-auto block h-4 w-px bg-border md:hidden" />
}

function StepCard({ step, p }: { step: Step; p: FlowProps }) {
  const Icon = ICON[step.type]
  const problems = p.errors[step.id] ?? []
  const here = p.people[step.id] ?? 0
  const chosen = p.selected === step.id
  return (
    <div className={cn('flex items-start gap-2 rounded-xl border bg-card p-3', chosen && 'ring-2 ring-ring', problems.length > 0 && 'border-destructive/60')}>
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <button
        type="button"
        onClick={() => p.onSelect(step.id)}
        aria-pressed={chosen}
        className="min-w-0 flex-1 rounded-sm text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="block font-medium">{describeStep(step, p.names)}</span>
        {here > 0 && (
          <span className="mt-0.5 inline-flex items-center gap-1 text-muted-foreground">
            <Users className="size-3.5" aria-hidden />
            {people(here)}
          </span>
        )}
        {problems.map(m => (
          <span key={m} className="mt-0.5 block text-destructive">
            {m}
          </span>
        ))}
      </button>
      {p.editable && (
        <button
          type="button"
          aria-label={`Togli il passo: ${describeStep(step, p.names)}`}
          onClick={() => p.onRemove(step.id)}
          className="hidden rounded-sm p-0.5 text-muted-foreground outline-none hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring md:block"
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      )}
    </div>
  )
}

/** One row of steps (the main one or a side of a branch), with "+" between them. */
function Row({ list, branchId, side, depth, p }: { list: Step[]; branchId: string | null; side?: 'yes' | 'no'; depth: number; p: FlowProps }) {
  const add = (index: number) =>
    p.editable ? (
      <AddHere
        at={{ branchId, side, index }}
        depth={depth}
        onAdd={p.onAdd}
        allowed={p.allowed}
        label={index === 0 ? 'Aggiungi un passo all’inizio' + (side ? (side === 'yes' ? ' del Sì' : ' del No') : '') : 'Aggiungi un passo qui'}
      />
    ) : (
      <Connector />
    )
  return (
    <div>
      {add(0)}
      {list.length === 0 && side && <p className="rounded-lg border border-dashed p-2 text-center text-sm text-muted-foreground">Nessun passo: va avanti</p>}
      {list.map((s, i) => (
        <div key={s.id}>
          <StepCard step={s} p={p} />
          {s.type === 'branch' && (
            <div className="mt-2 grid gap-3 md:grid-cols-2">
              {(['yes', 'no'] as const).map(k => (
                <div key={k} className="min-w-0 rounded-xl border border-dashed p-2">
                  <p className="text-center text-sm font-semibold">{k === 'yes' ? 'Sì' : 'No'}</p>
                  <Row list={k === 'yes' ? s.yes : s.no} branchId={s.id} side={k} depth={depth + 1} p={p} />
                </div>
              ))}
            </div>
          )}
          {add(i + 1)}
        </div>
      ))}
    </div>
  )
}

/** The steps from top to bottom; the two sides of a "if… then…" side by side (one under the other on a phone). */
export function Flow(p: FlowProps) {
  return <Row list={p.steps} branchId={null} depth={0} p={p} />
}
