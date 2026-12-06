'use client'

import { DndContext, KeyboardSensor, PointerSensor, closestCorners, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDownToLine, ChevronDown, ChevronUp, GripVertical, Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { LandingContent, PageBlock, PageBlockType, Section } from '@/features/landing/blocks'
import {
  ADDABLE_PAGE_BLOCKS,
  BACKGROUND_LABEL,
  PAGE_BLOCK_LABEL,
  addBlock,
  canNudge,
  findBlock,
  moveBlockTo,
  moveSection,
  newPageBlock,
  newSection,
  nudgeBlock,
  pageBlockSummary,
  removeBlock,
  setColumns,
} from '@/features/landing/edit'
import { cn } from '@/lib/utils'

const selectClass = 'h-8 rounded-lg border border-input bg-card px-2 text-sm'
const columnKey = (s: number, c: number) => `col:${s}:${c}`

type Props = { value: LandingContent; selected: string | null; readOnly: boolean; onSelect: (id: string | null) => void; onChange: (v: LandingContent) => void }

/**
 * The sections of the page, one under the other, each with its columns of blocks (tappa 13, choice 2A).
 * Blocks are dragged between sections and columns; with the keyboard, "Sposta su/giù" and "Sposta nella sezione…".
 */
export function SectionList({ value, selected, readOnly, onSelect, onChange }: Props) {
  const dndId = useId()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const sections = value.sections

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    const id = String(e.active.id)
    const over = String(e.over.id)
    if (over.startsWith('col:')) {
      const [, s, c] = over.split(':').map(Number)
      return onChange(moveBlockTo(value, id, { section: s, column: c }))
    }
    const to = findBlock(value, over)
    if (to) onChange(moveBlockTo(value, id, { section: to.section, column: to.column, index: to.index }))
  }

  const add = (section: number, column: number, type: PageBlockType) => {
    const b = newPageBlock(type)
    onChange(addBlock(value, { section, column }, b))
    onSelect(b.id)
  }
  const setSection = (i: number, patch: Partial<Section>) => onChange({ ...value, sections: sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) })

  return (
    <DndContext id={dndId} sensors={sensors} collisionDetection={closestCorners} onDragEnd={onDragEnd}>
      <ol aria-label="Sezioni della pagina" className="space-y-3">
        {sections.map((s, si) => (
          <li key={s.id} className="space-y-2 rounded-xl border bg-card p-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="mr-auto font-semibold">Sezione {si + 1}</h3>
              <label className="flex items-center gap-1 text-sm">
                <span className="sr-only">Sfondo della sezione {si + 1}</span>
                <select
                  className={selectClass}
                  value={s.background}
                  disabled={readOnly}
                  onChange={e => setSection(si, { background: e.target.value as Section['background'] })}
                >
                  {Object.entries(BACKGROUND_LABEL).map(([k, l]) => (
                    <option key={k} value={k}>
                      Sfondo: {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1 text-sm">
                <span className="sr-only">Colonne della sezione {si + 1}</span>
                <select
                  className={selectClass}
                  value={s.columns.length}
                  disabled={readOnly}
                  onChange={e => onChange(setColumns(value, si, Number(e.target.value) as 1 | 2 | 3))}
                >
                  <option value={1}>1 colonna</option>
                  <option value={2}>2 colonne</option>
                  <option value={3}>3 colonne</option>
                </select>
              </label>
              {!readOnly && (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Sposta su: sezione ${si + 1}`}
                    disabled={si === 0}
                    onClick={() => onChange(moveSection(value, si, si - 1))}
                  >
                    <ChevronUp aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Sposta giù: sezione ${si + 1}`}
                    disabled={si === sections.length - 1}
                    onClick={() => onChange(moveSection(value, si, si + 1))}
                  >
                    <ChevronDown aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Elimina: sezione ${si + 1}`}
                    disabled={sections.length === 1}
                    onClick={() => onChange({ ...value, sections: sections.filter((_, j) => j !== si) })}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </>
              )}
            </div>
            {s.background === 'image' && <p className="text-xs text-muted-foreground">Scegli l’immagine di sfondo nelle opzioni della sezione, qui sotto.</p>}
            <div className={cn('grid gap-2', s.columns.length === 2 && 'sm:grid-cols-2', s.columns.length === 3 && 'sm:grid-cols-3')}>
              {s.columns.map((col, ci) => (
                <Column
                  key={ci}
                  id={columnKey(si, ci)}
                  label={s.columns.length > 1 ? `Colonna ${ci + 1} della sezione ${si + 1}` : `Blocchi della sezione ${si + 1}`}
                  blocks={col}
                  value={value}
                  selected={selected}
                  readOnly={readOnly}
                  onSelect={onSelect}
                  onChange={onChange}
                  onAdd={type => add(si, ci, type)}
                />
              ))}
            </div>
            {s.background === 'image' && !readOnly && <SectionImage section={s} onChange={url => setSection(si, { imageUrl: url || undefined })} />}
          </li>
        ))}
      </ol>
      {!readOnly && (
        <Button type="button" variant="outline" className="mt-3" onClick={() => onChange({ ...value, sections: [...sections, newSection(1)] })}>
          <Plus aria-hidden />
          Aggiungi sezione
        </Button>
      )}
    </DndContext>
  )
}

function SectionImage({ section, onChange }: { section: Section; onChange: (url: string) => void }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">Indirizzo dell’immagine di sfondo</span>
      <input
        className="h-9 w-full rounded-lg border border-input bg-card px-2"
        placeholder="https://"
        value={section.imageUrl ?? ''}
        onChange={e => onChange(e.target.value)}
      />
    </label>
  )
}

function Column({
  id,
  label,
  blocks,
  value,
  selected,
  readOnly,
  onSelect,
  onChange,
  onAdd,
}: {
  id: string
  label: string
  blocks: PageBlock[]
  value: LandingContent
  selected: string | null
  readOnly: boolean
  onSelect: (id: string | null) => void
  onChange: (v: LandingContent) => void
  onAdd: (type: PageBlockType) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: readOnly })
  return (
    <div ref={setNodeRef} className={cn('min-w-0 space-y-1.5 rounded-lg border border-dashed p-1.5', isOver && 'border-primary')}>
      <SortableContext items={blocks.map(b => b.id)} strategy={verticalListSortingStrategy}>
        <ol aria-label={label} className="space-y-1.5">
          {blocks.map(b => (
            <Item key={b.id} block={b} value={value} active={selected === b.id} readOnly={readOnly} onSelect={onSelect} onChange={onChange} />
          ))}
        </ol>
      </SortableContext>
      {blocks.length === 0 && <p className="px-2 py-1 text-xs text-muted-foreground">Colonna vuota</p>}
      {!readOnly && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" size="sm" variant="ghost" className="w-full" />}>
            <Plus aria-hidden />
            Aggiungi blocco<span className="sr-only">: {label}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuGroup>
              {ADDABLE_PAGE_BLOCKS.map(t => (
                <DropdownMenuItem key={t} onClick={() => onAdd(t)}>
                  {PAGE_BLOCK_LABEL[t]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}

function Item({
  block,
  value,
  active,
  readOnly,
  onSelect,
  onChange,
}: {
  block: PageBlock
  value: LandingContent
  active: boolean
  readOnly: boolean
  onSelect: (id: string | null) => void
  onChange: (v: LandingContent) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id, disabled: readOnly })
  const summary = pageBlockSummary(block)
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'flex items-center gap-0.5 rounded-lg border bg-card p-1',
        active && 'border-primary ring-1 ring-primary',
        isDragging && 'opacity-70 shadow-lg',
      )}
    >
      {!readOnly && (
        <button
          type="button"
          aria-label={`Trascina: ${summary}`}
          className="flex size-7 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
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
        className="min-w-0 flex-1 truncate rounded-md px-2 py-1 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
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
            disabled={!canNudge(value, block.id, -1)}
            onClick={() => onChange(nudgeBlock(value, block.id, -1))}
          >
            <ChevronUp aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Sposta giù: ${summary}`}
            disabled={!canNudge(value, block.id, 1)}
            onClick={() => onChange(nudgeBlock(value, block.id, 1))}
          >
            <ChevronDown aria-hidden />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label={`Sposta nella sezione…: ${summary}`} />}>
              <ArrowDownToLine aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Sposta nella sezione…</DropdownMenuLabel>
                {value.sections.flatMap((s, si) =>
                  s.columns.map((_, ci) => (
                    <DropdownMenuItem key={`${si}-${ci}`} onClick={() => onChange(moveBlockTo(value, block.id, { section: si, column: ci }))}>
                      Sezione {si + 1}
                      {s.columns.length > 1 ? `, colonna ${ci + 1}` : ''}
                    </DropdownMenuItem>
                  )),
                )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Elimina: ${summary}`}
            onClick={() => {
              onChange(removeBlock(value, block.id))
              if (active) onSelect(null)
            }}
          >
            <Trash2 aria-hidden />
          </Button>
        </>
      )}
    </li>
  )
}
