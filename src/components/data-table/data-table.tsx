'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { Columns3 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { EmptyState } from '@/components/layout/empty-state'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export type DataColumn<Row> = {
  key: string
  label: string
  /** Shown when the user has not chosen columns yet. */
  defaultVisible?: boolean
  value: (row: Row) => React.ReactNode
}

type Props<Row extends { id: string }> = {
  /** Key for remembering the chosen columns on this device. */
  storageKey: string
  columns: DataColumn<Row>[]
  rows: Row[]
  rowHref: (row: Row) => string
  emptyText: string
  /** What to do when the list is empty ("Importa i tuoi clienti o aggiungine uno.") and the buttons to do it. */
  emptyHint?: string
  emptyAction?: React.ReactNode
  selectable?: boolean
  onSelectionChange?: (ids: string[]) => void
  /** Changing this clears the selection (e.g. after a bulk operation). */
  selectionResetKey?: string | number
}

function readStoredColumns(storageKey: string): string[] | null {
  try {
    const raw = window.localStorage.getItem(`crm.columns.${storageKey}`)
    return raw ? (JSON.parse(raw) as string[]) : null
  } catch {
    return null
  }
}

export function DataTable<Row extends { id: string }>({
  storageKey,
  columns,
  rows,
  rowHref,
  emptyText,
  emptyHint,
  emptyAction,
  selectable = false,
  onSelectionChange,
  selectionResetKey,
}: Props<Row>) {
  const defaults = useMemo(() => columns.filter(c => c.defaultVisible !== false).map(c => c.key), [columns])
  const [visible, setVisible] = useState<string[]>(defaults)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  // Columns are rebuilt on every render by the parent: depend on their keys, not on the array.
  const columnKeys = columns.map(c => c.key).join('|')
  useEffect(() => {
    const stored = readStoredColumns(storageKey)
    const known = columnKeys.split('|')
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
    if (stored) setVisible(stored.filter(k => known.includes(k)))
  }, [storageKey, columnKeys])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when the parent asks
    setSelected(new Set())
  }, [selectionResetKey, rows])

  function toggleColumn(key: string, on: boolean) {
    const next = on ? columns.map(c => c.key).filter(k => k === key || visible.includes(k)) : visible.filter(k => k !== key)
    setVisible(next)
    try {
      window.localStorage.setItem(`crm.columns.${storageKey}`, JSON.stringify(next))
    } catch {
      // Private mode: the choice simply is not remembered.
    }
  }

  function updateSelection(next: Set<string>) {
    setSelected(next)
    onSelectionChange?.([...next])
  }

  const shown = columns.filter(c => visible.includes(c.key))
  const allSelected = rows.length > 0 && rows.every(r => selected.has(r.id))

  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
            <Columns3 aria-hidden />
            Colonne
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Colonne visibili</DropdownMenuLabel>
              {columns.map(c => (
                <DropdownMenuCheckboxItem key={c.key} checked={visible.includes(c.key)} onCheckedChange={on => toggleColumn(c.key, on)}>
                  {c.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              {selectable && (
                <TableHead className="w-10">
                  <Checkbox
                    aria-label="Seleziona tutti"
                    checked={allSelected}
                    onCheckedChange={on => updateSelection(on ? new Set(rows.map(r => r.id)) : new Set())}
                  />
                </TableHead>
              )}
              {shown.map(c => (
                <TableHead key={c.key}>{c.label}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={shown.length + (selectable ? 1 : 0)} className="whitespace-normal">
                  <EmptyState title={emptyText} text={emptyHint} action={emptyAction} />
                </TableCell>
              </TableRow>
            ) : (
              rows.map(row => (
                <TableRow key={row.id} data-state={selected.has(row.id) ? 'selected' : undefined}>
                  {selectable && (
                    <TableCell>
                      <Checkbox
                        aria-label="Seleziona riga"
                        checked={selected.has(row.id)}
                        onCheckedChange={on => {
                          const next = new Set(selected)
                          if (on) next.add(row.id)
                          else next.delete(row.id)
                          updateSelection(next)
                        }}
                      />
                    </TableCell>
                  )}
                  {shown.map((c, i) => (
                    <TableCell key={c.key}>
                      {i === 0 ? (
                        <Link href={rowHref(row)} className="font-medium hover:underline">
                          {c.value(row) || '—'}
                        </Link>
                      ) : (
                        c.value(row)
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
