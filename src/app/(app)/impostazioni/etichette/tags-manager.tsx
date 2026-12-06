'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { COLOR_NAME, TagBadge } from '@/components/tags/tag-badge'
import { createTag, deleteTag, renameTag } from '@/features/tags/actions'
import type { Tag } from '@/features/tags/service'

const COLORS = Object.keys(COLOR_NAME)

function ColorSelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <select
      id={id}
      aria-label="Colore"
      className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
      value={value}
      onChange={e => onChange(e.target.value)}
    >
      {COLORS.map(c => (
        <option key={c} value={c}>
          {COLOR_NAME[c]}
        </option>
      ))}
    </select>
  )
}

export function TagsManager({ tags, uses = {}, canManage }: { tags: Tag[]; uses?: Record<string, string[]>; canManage: boolean }) {
  const [name, setName] = useState('')
  const [color, setColor] = useState('teal')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) setError(r.error ?? 'Errore')
      else after?.()
    })
  }

  return (
    <div className="space-y-6">
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {tags.length === 0 && <li className="p-3 text-sm text-muted-foreground">Ancora nessuna etichetta.</li>}
        {tags.map(t => (
          <TagRow key={t.id} tag={t} usedIn={uses[t.id] ?? []} pending={pending} run={run} canManage={canManage} />
        ))}
      </ul>
      <form
        className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4"
        onSubmit={e => {
          e.preventDefault()
          run(
            () => createTag({ name, color }),
            () => setName(''),
          )
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="tag-name">Nuova etichetta</Label>
          <Input id="tag-name" value={name} onChange={e => setName(e.target.value)} placeholder="es. VIP" required />
        </div>
        <ColorSelect id="tag-color" value={color} onChange={setColor} />
        <Button type="submit" disabled={pending}>
          Aggiungi
        </Button>
      </form>
      {!canManage && <p className="text-sm text-muted-foreground">Solo il titolare può rinominare o eliminare le etichette.</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

function TagRow({
  tag,
  usedIn,
  pending,
  run,
  canManage,
}: {
  tag: Tag
  usedIn: string[]
  pending: boolean
  run: (fn: () => Promise<{ ok: boolean; error?: string }>) => void
  canManage: boolean
}) {
  const [name, setName] = useState(tag.name)
  const [color, setColor] = useState(tag.color)
  return (
    <li className="flex flex-wrap items-center gap-2 p-3">
      <TagBadge name={name || tag.name} color={color} className="min-w-16 justify-center" />
      {!canManage ? null : (
        <>
          <Input aria-label="Nome dell'etichetta" className="max-w-48" value={name} onChange={e => setName(e.target.value)} />
          <ColorSelect id={`color-${tag.id}`} value={color} onChange={setColor} />
          <span className="ml-auto flex gap-1">
            <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => renameTag(tag.id, { name, color }))}>
              Salva
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => {
                if (confirm(`Eliminare l'etichetta "${tag.name}"? Verrà tolta da tutti i contatti e le aziende.${usedIn.length ? `\n\nÈ usata in: ${usedIn.join(', ')}.` : ''}`))
                  run(() => deleteTag(tag.id))
              }}
            >
              Elimina
            </Button>
          </span>
        </>
      )}
    </li>
  )
}
