'use client'

import { useState, useTransition } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { TaggableType } from '@/db/schema'
import { setEntityTags } from '@/features/tags/actions'
import type { Tag } from '@/features/tags/service'
import { TagBadge } from './tag-badge'

export function TagPicker({
  entityType,
  entityId,
  all,
  current,
  readOnly = false,
}: {
  entityType: TaggableType
  entityId: string
  all: Tag[]
  current: Tag[]
  readOnly?: boolean
}) {
  const [selected, setSelected] = useState(new Set(current.map(t => t.id)))
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function toggle(id: string, on: boolean) {
    const next = new Set(selected)
    if (on) next.add(id)
    else next.delete(id)
    setSelected(next)
    setError(null)
    startTransition(async () => {
      const r = await setEntityTags(entityType, entityId, [...next])
      if (!r.ok) setError(r.error)
    })
  }

  return (
    <section className="space-y-2">
      <h2 className="font-medium">Etichette</h2>
      <div className="flex flex-wrap items-center gap-2">
        {all
          .filter(t => selected.has(t.id))
          .map(t => (
            <TagBadge key={t.id} name={t.name} color={t.color} />
          ))}
        {readOnly && selected.size === 0 && <span className="text-sm text-muted-foreground">Nessuna etichetta.</span>}
        {!readOnly && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" disabled={pending} />}>
              <Plus aria-hidden />
              Etichette
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuGroup>
                <DropdownMenuLabel>{all.length === 0 ? 'Crea le etichette dalle impostazioni' : 'Scegli le etichette'}</DropdownMenuLabel>
                {all.map(t => (
                  <DropdownMenuCheckboxItem key={t.id} checked={selected.has(t.id)} onCheckedChange={on => toggle(t.id, on)}>
                    <TagBadge name={t.name} color={t.color} />
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
