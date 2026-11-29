'use client'

import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { MoreHorizontal } from 'lucide-react'
import Link from 'next/link'
import { useId, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { moveDeal } from '@/features/sales/deal-actions'
import { formatEuro } from '@/lib/money'
import { cn } from '@/lib/utils'
import { LostReasonDialog } from './lost-reason-dialog'

export type BoardStage = { id: string; name: string; kind: 'open' | 'won' | 'lost' }
export type BoardDeal = { id: string; title: string; valueCents: number; customer: string | null; expectedCloseOn: string | null; stageId: string }
export type BoardColumnData = { stage: BoardStage; deals: BoardDeal[]; count: number; totalCents: number }

const dateText = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })

/**
 * The deals of a pipeline in columns (plan tappa 7, Task 3). Moved by dragging, or from the card menu "Sposta in…"
 * (keyboard and phone). On a phone one column at a time, chosen from the stage buttons on top.
 */
export function DealBoard({ columns: initial, canEdit, lostReasons }: { columns: BoardColumnData[]; canEdit: boolean; lostReasons: string[] }) {
  const dndId = useId()
  const [columns, setColumns] = useState(initial)
  const [seen, setSeen] = useState(initial)
  if (initial !== seen) {
    setSeen(initial)
    setColumns(initial)
  }
  const [mobileStage, setMobileStage] = useState(initial.find(c => c.stage.kind === 'open')?.stage.id ?? initial[0]?.stage.id)
  const [status, setStatus] = useState('')
  const [asking, setAsking] = useState<{ deal: BoardDeal; stageId: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const apply = (deal: BoardDeal, stageId: string, reason?: string) => {
    const before = columns
    const to = columns.find(c => c.stage.id === stageId)!
    setColumns(
      columns.map(c =>
        c.stage.id === deal.stageId
          ? { ...c, deals: c.deals.filter(d => d.id !== deal.id), count: c.count - 1, totalCents: c.totalCents - deal.valueCents }
          : c.stage.id === stageId
            ? { ...c, deals: [{ ...deal, stageId }, ...c.deals], count: c.count + 1, totalCents: c.totalCents + deal.valueCents }
            : c,
      ),
    )
    startTransition(async () => {
      const r = await moveDeal(deal.id, stageId, reason)
      if (r.ok) setStatus(`${deal.title}: spostata in “${to.stage.name}”.`)
      else {
        setColumns(before)
        setStatus(r.error)
      }
    })
  }
  const move = (deal: BoardDeal, stageId: string) => {
    if (deal.stageId === stageId) return
    const to = columns.find(c => c.stage.id === stageId)
    if (!to) return
    if (to.stage.kind === 'lost') setAsking({ deal, stageId })
    else apply(deal, stageId)
  }
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over) return
    const deal = columns.flatMap(c => c.deals).find(d => d.id === e.active.id)
    if (deal) move(deal, String(e.over.id))
  }

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Fasi" className="flex gap-1 overflow-x-auto md:hidden">
        {columns.map(c => (
          <button
            key={c.stage.id}
            type="button"
            role="tab"
            aria-selected={mobileStage === c.stage.id}
            onClick={() => setMobileStage(c.stage.id)}
            className={cn(
              'shrink-0 rounded-full border px-3 py-1 text-sm',
              mobileStage === c.stage.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-card',
            )}
          >
            {c.stage.name} <span className="tabular-nums">{c.count}</span>
          </button>
        ))}
      </div>
      <DndContext id={dndId} sensors={sensors} onDragEnd={onDragEnd}>
        <div className="flex gap-3 overflow-x-auto pb-2">
          {columns.map(c => (
            <Column key={c.stage.id} column={c} hiddenOnPhone={mobileStage !== c.stage.id}>
              {c.deals.map(d => (
                <Card key={d.id} deal={d} stages={columns.map(x => x.stage)} canEdit={canEdit} pending={pending} onMove={stageId => move(d, stageId)} />
              ))}
              {c.count > c.deals.length && (
                <p className="px-1 text-xs text-muted-foreground">e altre {c.count - c.deals.length}: le trovi nella vista a tabella.</p>
              )}
            </Column>
          ))}
        </div>
      </DndContext>
      <p role="status" className="sr-only">
        {status}
      </p>
      {asking && (
        <LostReasonDialog
          open
          title={asking.deal.title}
          reasons={lostReasons}
          pending={pending}
          onCancel={() => setAsking(null)}
          onConfirm={reason => {
            apply(asking.deal, asking.stageId, reason)
            setAsking(null)
          }}
        />
      )}
    </div>
  )
}

function Column({ column, hiddenOnPhone, children }: { column: BoardColumnData; hiddenOnPhone: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: column.stage.id })
  const headingId = useId()
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      className={cn('w-full shrink-0 space-y-2 rounded-xl border bg-muted/40 p-2 md:block md:w-72', hiddenOnPhone && 'hidden', isOver && 'ring-2 ring-ring')}
    >
      <header className="flex items-baseline justify-between gap-2 px-1">
        <h2 id={headingId} className="text-sm font-semibold">
          {column.stage.name}
        </h2>
        <p className="text-xs text-muted-foreground tabular-nums">
          {column.count} · {formatEuro(column.totalCents)}
        </p>
      </header>
      <ul className="space-y-2" aria-label={`Trattative in ${column.stage.name}`}>
        {children}
      </ul>
    </section>
  )
}

function Card({
  deal,
  stages,
  canEdit,
  pending,
  onMove,
}: {
  deal: BoardDeal
  stages: BoardStage[]
  canEdit: boolean
  pending: boolean
  onMove: (stageId: string) => void
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: deal.id, disabled: !canEdit })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={cn('rounded-lg border bg-card p-2 text-sm shadow-xs', isDragging && 'z-10 opacity-80 shadow-md')}
      aria-label={deal.title}
    >
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1 touch-none" {...(canEdit ? listeners : {})} {...(canEdit ? attributes : {})} role={undefined} tabIndex={-1}>
          <Link href={`/trattative/${deal.id}`} className="block font-medium hover:underline">
            {deal.title}
          </Link>
          {deal.customer && <p className="truncate text-muted-foreground">{deal.customer}</p>}
          <p className="mt-1 flex justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">{formatEuro(deal.valueCents)}</span>
            {deal.expectedCloseOn && <span>entro il {dateText(deal.expectedCloseOn)}</span>}
          </p>
        </div>
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label={`Sposta ${deal.title}`} disabled={pending} />}>
              <MoreHorizontal aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {stages
                .filter(s => s.id !== deal.stageId)
                .map(s => (
                  <DropdownMenuItem key={s.id} onClick={() => onMove(s.id)}>
                    Sposta in “{s.name}”
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </li>
  )
}
