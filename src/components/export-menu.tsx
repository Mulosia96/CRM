'use client'

import { useSearchParams } from 'next/navigation'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

/** Columns the list shows on this device (same storage as DataTable), mapped to export keys. */
function visibleColumns(storageKey: string): string[] {
  try {
    const raw = window.localStorage.getItem(`crm.columns.${storageKey}`)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

/** "Esporta" over a list: exports what the list shows (search, filter, segment, columns). */
export function ExportMenu({ object }: { object: 'contact' | 'company' }) {
  const params = useSearchParams()

  function href(format: 'csv' | 'xlsx') {
    const p = new URLSearchParams()
    p.set('object', object)
    p.set('format', format)
    for (const key of ['q', 'filtro', 'segmento']) {
      const v = params.get(key)
      if (v) p.set(key, v)
    }
    const cols = visibleColumns(object === 'contact' ? 'contacts' : 'companies')
    if (cols.length > 0) p.set('columns', cols.join(','))
    return `/esporta?${p.toString()}`
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="sm" variant="outline" />}>
        <Download aria-hidden />
        Esporta
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Esporta l’elenco come lo vedi</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => (window.location.href = href('xlsx'))}>Excel (.xlsx)</DropdownMenuItem>
          <DropdownMenuItem onClick={() => (window.location.href = href('csv'))}>CSV</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
