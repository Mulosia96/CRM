'use client'

import { Braces } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export const MERGE_CHOICES = [
  { label: 'Nome', token: '{{nome}}' },
  { label: 'Punti', token: '{{punti}}' },
  { label: 'Livello', token: '{{livello}}' },
  { label: 'Premio disponibile', token: '{{premio}}' },
  { label: 'Nome dell’attività', token: '{{attivita}}' },
] as const

/** "Inserisci campo": the automatic fields, filled for every person when the email leaves. */
export function MergeFieldMenu({ onPick }: { onPick: (token: string) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" />}>
        <Braces aria-hidden />
        Inserisci campo
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Si riempie per ogni persona</DropdownMenuLabel>
          {MERGE_CHOICES.map(c => (
            <DropdownMenuItem key={c.token} onClick={() => onPick(c.token)}>
              {c.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** `token` inserted at `pos` of `value`, with a space before it when the text before does not end with one. */
export function insertToken(value: string, token: string, pos: number | null): string {
  const at = pos === null || pos > value.length ? value.length : pos
  const before = value.slice(0, at)
  const space = before && !/\s$/.test(before) ? ' ' : ''
  return before + space + token + value.slice(at)
}
