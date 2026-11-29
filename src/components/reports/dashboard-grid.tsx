'use client'

import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, MoreHorizontal } from 'lucide-react'
import Link from 'next/link'
import { useId, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { removeTile, saveLayout } from '@/features/reports/dashboard-actions'
import { cn } from '@/lib/utils'

export type GridTile = {
  id: string
  width: number
  height: number
  title: string
  reportId: string | null
  /** False when the report does not depend on the period of the page. */
  timed: boolean
  fixed: boolean
}

const WIDTHS = [3, 6, 9, 12]
const WIDTH_CLASS: Record<number, string> = { 3: 'md:col-span-3', 6: 'md:col-span-6', 9: 'md:col-span-9', 12: 'md:col-span-12' }
const HEIGHT_CLASS: Record<number, string> = { 1: 'md:row-span-1', 2: 'md:row-span-2', 3: 'md:row-span-3', 4: 'md:row-span-4' }
const WIDTH_NAME: Record<number, string> = { 3: 'piccolo', 6: 'medio', 9: 'grande', 12: 'intero' }

/**
 * The tiles of a dashboard on a 12-column grid (one column on the phone). Editors drag them by the handle,
 * or use the menu of each tile (keyboard and screen readers); every change is saved at once.
 */
export function DashboardGrid({
  dashboardId,
  tiles: initial,
  bodies,
  canEdit,
}: {
  dashboardId: string
  tiles: GridTile[]
  bodies: Record<string, React.ReactNode>
  canEdit: boolean
}) {
  const dndId = useId()
  const [tiles, setTiles] = useState(initial)
  // A tile added or removed elsewhere (or another layout after a refresh) replaces the local one. Same layout:
  // nothing changes, so an open menu stays open while the server saves (no remount through a key).
  const layout = initial.map(t => `${t.id}:${t.width}:${t.height}`).join()
  const [seen, setSeen] = useState(layout)
  if (layout !== seen) {
    setSeen(layout)
    setTiles(initial)
  }
  const [status, setStatus] = useState('')
  const [, startTransition] = useTransition()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const commit = (next: GridTile[], said: string) => {
    const before = tiles
    setTiles(next)
    startTransition(async () => {
      const r = await saveLayout(
        dashboardId,
        next.map(t => ({ id: t.id, width: t.width, height: t.height })),
      )
      if (r.ok) setStatus(said)
      else {
        setTiles(before)
        setStatus(r.error)
      }
    })
  }
  // Fixed tiles ("Da fare oggi") stay first: nothing moves before them.
  const pinned = tiles.findIndex(t => !t.fixed) === -1 ? tiles.length : tiles.findIndex(t => !t.fixed)
  const move = (from: number, to: number) => {
    if (to < pinned || to >= tiles.length || from < pinned) return
    commit(arrayMove(tiles, from, to), `${tiles[from].title}: spostato in posizione ${to + 1} di ${tiles.length}.`)
  }
  const resize = (i: number, width: number, height: number) => {
    const t = tiles[i]
    commit(
      tiles.map((x, j) => (j === i ? { ...x, width, height } : x)),
      `${t.title}: ${WIDTH_NAME[width]}, alto ${height}.`,
    )
  }
  const remove = (i: number) => {
    const t = tiles[i]
    const before = tiles
    setTiles(tiles.filter((_, j) => j !== i))
    startTransition(async () => {
      const r = await removeTile(dashboardId, t.id)
      if (r.ok) setStatus(`${t.title}: tolto dalla dashboard.`)
      else {
        setTiles(before)
        setStatus(r.error)
      }
    })
  }
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    move(
      tiles.findIndex(t => t.id === e.active.id),
      tiles.findIndex(t => t.id === e.over!.id),
    )
  }

  return (
    <>
      <p role="status" className="sr-only">
        {status}
      </p>
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={tiles.map(t => t.id)} strategy={rectSortingStrategy}>
          <ul className="grid grid-cols-1 gap-4 md:auto-rows-[10rem] md:grid-cols-12">
            {tiles.map((t, i) => (
              <TileFrame key={t.id} tile={t} index={i} first={pinned} count={tiles.length} canEdit={canEdit} onMove={move} onResize={resize} onRemove={remove}>
                {bodies[t.id]}
              </TileFrame>
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </>
  )
}

function TileFrame({
  tile,
  index,
  first,
  count,
  canEdit,
  onMove,
  onResize,
  onRemove,
  children,
}: {
  tile: GridTile
  index: number
  /** The first position a tile can move to (fixed tiles come before it). */
  first: number
  count: number
  canEdit: boolean
  onMove: (from: number, to: number) => void
  onResize: (i: number, width: number, height: number) => void
  onRemove: (i: number) => void
  children: React.ReactNode
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: tile.id, disabled: !canEdit || tile.fixed })
  const w = WIDTHS.indexOf(tile.width)
  const headingId = `tile-${tile.id}`
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      aria-labelledby={headingId}
      className={cn(
        'flex min-h-40 min-w-0 flex-col rounded-xl border bg-card p-4 text-card-foreground',
        WIDTH_CLASS[tile.width],
        HEIGHT_CLASS[tile.height],
        isDragging && 'z-10 shadow-lg',
      )}
    >
      <div className="mb-2 flex items-start gap-1">
        {canEdit && !tile.fixed && (
          <button
            type="button"
            className="-ml-1 cursor-grab rounded-md p-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Trascina ${tile.title}`}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="size-4" aria-hidden />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="truncate font-semibold">
            {tile.reportId ? (
              <Link href={`/report/${tile.reportId}`} className="hover:underline">
                {tile.title}
              </Link>
            ) : (
              tile.title
            )}
          </h2>
          {tile.reportId && !tile.timed && <p className="text-xs text-muted-foreground">Non dipende dal periodo</p>}
        </div>
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label={`Cambia il riquadro ${tile.title}`} />}>
              <MoreHorizontal aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {!tile.fixed && (
                <>
                  <DropdownMenuItem disabled={index <= first} onClick={() => onMove(index, index - 1)}>
                    Sposta prima
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={index === count - 1} onClick={() => onMove(index, index + 1)}>
                    Sposta dopo
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem disabled={w === WIDTHS.length - 1} onClick={() => onResize(index, WIDTHS[w + 1], tile.height)}>
                Più largo
              </DropdownMenuItem>
              <DropdownMenuItem disabled={w === 0} onClick={() => onResize(index, WIDTHS[w - 1], tile.height)}>
                Più stretto
              </DropdownMenuItem>
              <DropdownMenuItem disabled={tile.height === 4} onClick={() => onResize(index, tile.width, tile.height + 1)}>
                Più alto
              </DropdownMenuItem>
              <DropdownMenuItem disabled={tile.height === 1} onClick={() => onResize(index, tile.width, tile.height - 1)}>
                Più basso
              </DropdownMenuItem>
              {!tile.fixed && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => onRemove(index)}>
                    Togli dalla dashboard
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </li>
  )
}
