'use client'

import { DndContext, DragOverlay, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  AlarmClock,
  ArrowDown,
  Bell,
  Clock,
  Flag,
  GitBranch,
  GripVertical,
  List,
  ListChecks,
  Mail,
  Maximize,
  Milestone,
  Minus,
  Move,
  Plus,
  Square,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { describeStep, type Names } from '@/features/automations/describe'
import { idsInside, type Place } from '@/features/automations/edit'
import { LIMITS, type Step, type StepType } from '@/features/automations/schema'
import { cn } from '@/lib/utils'
import type { Allowed } from './types'

// Automazioni a diagramma (plan tappa 11, Task 3, choice 5): drawn with HTML and CSS, the blocks in a column joined by
// arrows; a "if… then…" opens two columns (Sì / No) that close again below. Blocks are moved by dragging them onto an
// arrow, or with the keyboard: "Sposta", then the arrow. Zoom and "Adatta" on a computer; on a phone it reads top-down.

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
  /** Where people enter, in words: the block on top. */
  start: string
  /** People waiting on each step now. */
  people: Record<string, number>
  /** Problems to fix, by step. */
  errors: Record<string, string[]>
  selected: string | null
  onSelect: (id: string) => void
  onAdd: (at: Place, type: StepType) => void
  /** For a "if… then…" with steps inside: the side to keep (null = none). */
  onRemove: (id: string, keep?: 'yes' | 'no' | null) => void
  /** False when the move is not possible (into itself, too deep). */
  onMove: (id: string, to: Place) => boolean
  allowed: Allowed
  editable: boolean
}

const people = (n: number) => (n === 1 ? '1 persona qui' : `${n.toLocaleString('it-IT')} persone qui`)
const placeKey = (p: Place) => `${p.branchId ?? 'main'}:${p.side ?? ''}:${p.index}`
const ZOOMS = [0.5, 0.6, 0.75, 0.9, 1, 1.15, 1.3]

type Shared = FlowProps & {
  /** The step being moved (by dragging or with "Sposta"), and the branches it cannot go into. */
  moving: { id: string; inside: Set<string>; byKeys: boolean } | null
  startKeyMove: (id: string) => void
  dropKeyMove: (to: Place) => void
}
const FlowContext = createContext<Shared | null>(null)
const useFlow = () => useContext(FlowContext)!

/** The arrow between two blocks: "+" to add, a place to drop a block, "Sposta qui" while moving with the keyboard. */
function Arrow({ at, depth, label }: { at: Place; depth: number; label: string }) {
  const p = useFlow()
  const [open, setOpen] = useState(false)
  const forbidden = !!p.moving && at.branchId !== null && p.moving.inside.has(at.branchId)
  const { setNodeRef, isOver } = useDroppable({ id: placeKey(at), data: at, disabled: !p.editable || forbidden })
  const types: StepType[] = ['email', 'wait']
  if (depth < LIMITS.depth) types.push('branch')
  if (p.allowed.tags) types.push('tag', 'stage')
  if (p.allowed.lists) types.push('list')
  types.push('notify')
  if (p.allowed.sales) types.push('reminder')
  if (p.allowed.tasks) types.push('task')
  types.push('end')
  return (
    <div ref={setNodeRef} className={cn('flex flex-col items-center rounded-lg px-6 transition-colors', isOver && 'bg-primary/10')}>
      <span aria-hidden className={cn('h-3 w-px bg-border', isOver && 'bg-primary')} />
      {p.editable && p.moving?.byKeys && !forbidden ? (
        <button
          type="button"
          onClick={() => p.dropKeyMove(at)}
          aria-label={`Sposta qui: ${label.replace(/^Aggiungi un passo /, '').toLowerCase()}`}
          className="rounded-full border border-primary bg-card px-2 py-0.5 text-xs font-medium text-primary outline-none hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring"
        >
          Sposta qui
        </button>
      ) : p.editable && !p.moving ? (
        <button
          type="button"
          aria-expanded={open}
          aria-label={label}
          onClick={() => setOpen(!open)}
          className="flex size-6 items-center justify-center rounded-full border bg-card text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="size-3.5" aria-hidden />
        </button>
      ) : (
        <span aria-hidden className={cn('h-3 w-px bg-border', isOver && 'bg-primary')} />
      )}
      {open && !p.moving && (
        <div className="mt-1 flex w-64 flex-wrap justify-center gap-1.5 rounded-lg border bg-card p-2 shadow-sm">
          {types.map(t => {
            const Icon = ICON[t]
            return (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setOpen(false)
                  p.onAdd(at, t)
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
      <ArrowDown aria-hidden className={cn('-mt-0.5 size-3.5 text-border', isOver && 'text-primary')} />
    </div>
  )
}

function CardBody({ step, names }: { step: Step; names: Names }) {
  const Icon = ICON[step.type]
  return (
    <span className="flex items-start gap-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="block font-medium">{describeStep(step, names)}</span>
    </span>
  )
}

function StepCard({ step }: { step: Step }) {
  const p = useFlow()
  const [askKeep, setAskKeep] = useState(false)
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: step.id, disabled: !p.editable })
  const problems = p.errors[step.id] ?? []
  const here = p.people[step.id] ?? 0
  const chosen = p.selected === step.id
  const text = describeStep(step, p.names)
  const hasInside = step.type === 'branch' && step.yes.length + step.no.length > 0
  const movingThis = p.moving?.id === step.id
  return (
    <div
      ref={setNodeRef}
      className={cn(
        'w-64 rounded-xl border bg-card p-3 text-sm shadow-xs',
        chosen && 'ring-2 ring-ring',
        problems.length > 0 && 'border-destructive/60',
        (isDragging || movingThis) && 'opacity-50',
      )}
    >
      <div className="flex items-start gap-1">
        {p.editable && (
          <button
            type="button"
            aria-label={`Trascina per spostare: ${text}`}
            className="-ml-1 hidden cursor-grab touch-none rounded-sm p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:block"
            {...attributes}
            {...listeners}
            tabIndex={-1}
          >
            <GripVertical className="size-4" aria-hidden />
          </button>
        )}
        <button
          type="button"
          onClick={() => p.onSelect(step.id)}
          aria-pressed={chosen}
          className="min-w-0 flex-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CardBody step={step} names={p.names} />
          {here > 0 && (
            <span className="mt-1 inline-flex items-center gap-1 text-muted-foreground">
              <Users className="size-3.5" aria-hidden />
              {people(here)}
            </span>
          )}
          {problems.map(m => (
            <span key={m} className="mt-1 block text-destructive">
              {m}
            </span>
          ))}
        </button>
      </div>
      {p.editable && !p.moving && (
        <div className="mt-2 flex justify-end gap-1 border-t pt-2">
          <button
            type="button"
            onClick={() => p.startKeyMove(step.id)}
            aria-label={`Sposta: ${text}`}
            className="inline-flex items-center gap-1 rounded-sm px-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Move className="size-3.5" aria-hidden />
            Sposta
          </button>
          <button
            type="button"
            onClick={() => (hasInside ? setAskKeep(true) : p.onRemove(step.id))}
            aria-label={`Togli: ${text}`}
            className="inline-flex items-center gap-1 rounded-sm px-1 text-xs text-muted-foreground outline-none hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Trash2 className="size-3.5" aria-hidden />
            Togli
          </button>
        </div>
      )}
      {askKeep && step.type === 'branch' && (
        <div role="alertdialog" aria-label="Quale ramo tieni?" className="mt-2 space-y-2 rounded-lg border border-warning/60 bg-warning/10 p-2">
          <p className="font-medium">Quale ramo tieni?</p>
          <p className="text-xs text-muted-foreground">I passi del ramo che tieni prendono il posto del “se… allora…”.</p>
          <div className="flex flex-wrap gap-1">
            <Button size="sm" variant="outline" onClick={() => p.onRemove(step.id, 'yes')}>
              Tieni il Sì
            </Button>
            <Button size="sm" variant="outline" onClick={() => p.onRemove(step.id, 'no')}>
              Tieni il No
            </Button>
            <Button size="sm" variant="outline" onClick={() => p.onRemove(step.id, null)}>
              Togli tutto
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAskKeep(false)}>
              Annulla
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

/** The two sides of a "if… then…", side by side, joined above and below. */
function Sides({ step, depth }: { step: Extract<Step, { type: 'branch' }>; depth: number }) {
  return (
    <div className="flex items-start">
      {(['yes', 'no'] as const).map(k => {
        const half = k === 'yes' ? { left: '50%', right: 0 } : { left: 0, right: '50%' }
        return (
          <div key={k} className="relative flex min-w-0 flex-col items-center self-stretch px-3">
            <span aria-hidden className="absolute top-0 h-px bg-border" style={half} />
            <span aria-hidden className="h-3 w-px bg-border" />
            <span className="rounded-full border bg-muted px-2 py-0.5 text-xs font-semibold">{k === 'yes' ? 'Sì' : 'No'}</span>
            <Column list={step[k]} branchId={step.id} side={k} depth={depth + 1} />
            <span aria-hidden className="w-px flex-1 bg-border" />
            <span aria-hidden className="absolute bottom-0 h-px bg-border" style={half} />
          </div>
        )
      })}
    </div>
  )
}

/** One column of blocks (the main one or a side of a branch), with an arrow before each block and after the last. */
function Column({ list, branchId, side, depth }: { list: Step[]; branchId: string | null; side?: 'yes' | 'no'; depth: number }) {
  const { names } = useFlow()
  const where = side ? (side === 'yes' ? ' nel Sì' : ' nel No') : ''
  return (
    <div className="flex flex-col items-center">
      <Arrow at={{ branchId, side, index: 0 }} depth={depth} label={`Aggiungi un passo all’inizio${where}`} />
      {list.length === 0 && side && <p className="w-40 rounded-lg border border-dashed p-2 text-center text-xs text-muted-foreground">Nessun passo: va avanti</p>}
      {list.map((s, i) => (
        <div key={s.id} className="flex flex-col items-center">
          <StepCard step={s} />
          {s.type === 'branch' && (
            <>
              <span aria-hidden className="h-3 w-px bg-border" />
              <Sides step={s} depth={depth} />
            </>
          )}
          <Arrow at={{ branchId, side, index: i + 1 }} depth={depth} label={`Aggiungi un passo dopo “${describeStep(s, names)}”${where}`} />
        </div>
      ))}
    </div>
  )
}

function useWide() {
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const m = window.matchMedia('(min-width: 768px)')
    const on = () => setWide(m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}

/** The diagram: the start on top, the blocks below. Zoom and moving the sheet on a computer. */
export function Flow(props: FlowProps) {
  const wide = useWide()
  const [zoom, setZoom] = useState(1)
  const [moving, setMoving] = useState<Shared['moving']>(null)
  const [dragged, setDragged] = useState<Step | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const drawing = useRef<HTMLDivElement>(null)
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const all = (list: Step[]): Step[] => list.flatMap(s => (s.type === 'branch' ? [s, ...all(s.yes), ...all(s.no)] : [s]))
  const stepById = (id: string) => all(props.steps).find(s => s.id === id)

  const move = (id: string, to: Place) => {
    const done = props.onMove(id, to)
    setNotice(done ? null : 'Qui non può andare: un “se… allora…” non entra in sé stesso e al massimo se ne mettono due uno dentro l’altro.')
  }
  const shared: Shared = {
    ...props,
    moving,
    startKeyMove: id => {
      const s = stepById(id)
      if (!s) return
      setNotice(null)
      setMoving({ id, inside: idsInside(s), byKeys: true })
    },
    dropKeyMove: to => {
      if (moving) move(moving.id, to)
      setMoving(null)
    },
  }

  // "Adatta": the diagram in view. The first time, only if it is larger than the sheet.
  const fit = (onlyShrink = false) => {
    if (!sheet.current || !drawing.current) return
    // The size on screen divided by the zoom in use: the size at 100%.
    const r = drawing.current.getBoundingClientRect()
    const w = r.width / zoom
    const h = r.height / zoom
    // The whole width always; the whole height only while the blocks stay readable (a long diagram scrolls).
    const best = Math.min(1, (sheet.current.clientWidth - 32) / w, Math.max((sheet.current.clientHeight - 32) / h, 0.75))
    const z = ZOOMS.reduce((a, b) => (b <= best && b > a ? b : a), ZOOMS[0])
    if (!onlyShrink || z < 1) setZoom(z)
    sheet.current.scrollTo({ left: 0, top: 0 })
  }
  useLayoutEffect(() => {
    if (wide) fit(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the width of the page changes
  }, [wide])

  const onDragEnd = (e: DragEndEvent) => {
    setDragged(null)
    setMoving(null)
    if (e.over) move(String(e.active.id), e.over.data.current as Place)
  }

  const z = wide ? zoom : 1
  return (
    <FlowContext.Provider value={shared}>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={e => {
          const s = stepById(String(e.active.id))
          if (!s) return
          setDragged(s)
          setMoving({ id: s.id, inside: idsInside(s), byKeys: false })
        }}
        onDragCancel={() => {
          setDragged(null)
          setMoving(null)
        }}
        onDragEnd={onDragEnd}
      >
        <div className="space-y-2">
          {(moving?.byKeys || notice) && (
            <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/60 p-2 text-sm">
              {moving?.byKeys ? (
                <>
                  <span>Scegli dove spostare il passo: premi “Sposta qui” sulla freccia.</span>
                  <Button size="sm" variant="ghost" onClick={() => setMoving(null)}>
                    <X aria-hidden />
                    Annulla
                  </Button>
                </>
              ) : (
                <span className="text-destructive">{notice}</span>
              )}
            </div>
          )}
          {wide && (
            <div className="flex items-center justify-end gap-1">
              <Button size="icon-sm" variant="outline" aria-label="Rimpicciolisci" disabled={zoom <= ZOOMS[0]} onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)])}>
                <Minus aria-hidden />
              </Button>
              <span className="w-12 text-center text-sm tabular-nums" aria-live="polite">
                {Math.round(zoom * 100)}%
              </span>
              <Button
                size="icon-sm"
                variant="outline"
                aria-label="Ingrandisci"
                disabled={zoom >= ZOOMS[ZOOMS.length - 1]}
                onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)])}
              >
                <Plus aria-hidden />
              </Button>
              <Button size="sm" variant="outline" onClick={() => fit()}>
                <Maximize aria-hidden />
                Adatta
              </Button>
            </div>
          )}
          {/* The sheet scrolls; dragging its background moves it (the blocks and buttons keep their own clicks). */}
          <div
            ref={sheet}
            className={cn('rounded-lg bg-muted/30', wide ? 'h-[70vh] cursor-grab overflow-auto active:cursor-grabbing' : 'overflow-x-auto')}
            onPointerDown={e => {
              if (!wide || (e.target as HTMLElement).closest('button, a, input, select, [role="alertdialog"]')) return
              pan.current = { x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop }
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={e => {
              if (!pan.current) return
              e.currentTarget.scrollLeft = pan.current.left - (e.clientX - pan.current.x)
              e.currentTarget.scrollTop = pan.current.top - (e.clientY - pan.current.y)
            }}
            onPointerUp={() => {
              pan.current = null
            }}
          >
            <div ref={drawing} className="mx-auto flex w-max min-w-full flex-col items-center p-4" style={{ zoom: z }}>
              <div className="flex w-64 items-start gap-2 rounded-xl border border-primary/50 bg-card p-3 text-sm">
                <Flag className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>
                  <span className="block text-xs font-semibold text-muted-foreground uppercase">Partenza</span>
                  <span className="font-medium">{props.start}</span>
                </span>
              </div>
              <Column list={props.steps} branchId={null} depth={0} />
              <div className="flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-sm text-muted-foreground">
                <Square className="size-3.5" aria-hidden />
                Fine
              </div>
            </div>
          </div>
        </div>
        <DragOverlay dropAnimation={null}>
          {dragged && (
            <div className="w-64 rounded-xl border bg-card p-3 text-sm shadow-lg">
              <CardBody step={dragged} names={props.names} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </FlowContext.Provider>
  )
}
