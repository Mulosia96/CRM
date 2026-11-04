'use client'

import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ChevronDown, ChevronUp, GripVertical, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { Button } from '@/components/ui/button'
import type { Block } from '@/features/email/blocks'
import { cn } from '@/lib/utils'
import { blockSummary } from './block-meta'

type Props = {
  blocks: Block[]
  selected: string | null
  readOnly: boolean
  onSelect: (id: string) => void
  onMove: (from: number, to: number) => void
  onRemove: (id: string) => void
}

/** The blocks of the email, in order: drag them by the handle, or move them with the buttons (keyboard and screen readers). */
export function BlockList({ blocks, selected, readOnly, onSelect, onMove, onRemove }: Props) {
  // The same id on the server and in the browser: without it dnd-kit numbers its descriptions differently and hydration fails.
  const dndId = useId()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    onMove(
      blocks.findIndex(b => b.id === e.active.id),
      blocks.findIndex(b => b.id === e.over!.id),
    )
  }
  return (
    <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={blocks.map(b => b.id)} strategy={verticalListSortingStrategy}>
        <ol aria-label="Blocchi dell’email" className="space-y-1.5">
          {blocks.map((b, i) => (
            <Item
              key={b.id}
              block={b}
              index={i}
              last={i === blocks.length - 1}
              active={selected === b.id}
              readOnly={readOnly}
              onSelect={onSelect}
              onMove={onMove}
              onRemove={onRemove}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}

function Item({
  block,
  index,
  last,
  active,
  readOnly,
  onSelect,
  onMove,
  onRemove,
}: {
  block: Block
  index: number
  last: boolean
  active: boolean
  readOnly: boolean
  onSelect: (id: string) => void
  onMove: (from: number, to: number) => void
  onRemove: (id: string) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id, disabled: readOnly })
  const summary = blockSummary(block)
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'flex items-center gap-1 rounded-lg border bg-card p-1',
        active && 'border-primary ring-1 ring-primary',
        isDragging && 'opacity-70 shadow-lg',
      )}
    >
      {!readOnly && (
        <button
          type="button"
          aria-label={`Trascina: ${summary}`}
          className="flex size-8 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
      )}
      <button
        type="button"
        aria-pressed={active}
        onClick={() => onSelect(block.id)}
        className="min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      >
        {summary}
      </button>
      {!readOnly && (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Sposta su: ${summary}`}
            disabled={index === 0}
            onClick={() => onMove(index, index - 1)}
          >
            <ChevronUp aria-hidden />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Sposta giù: ${summary}`} disabled={last} onClick={() => onMove(index, index + 1)}>
            <ChevronDown aria-hidden />
          </Button>
          {block.type !== 'footer' && (
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Elimina: ${summary}`} onClick={() => onRemove(block.id)}>
              <Trash2 aria-hidden />
            </Button>
          )}
        </>
      )}
    </li>
  )
}
