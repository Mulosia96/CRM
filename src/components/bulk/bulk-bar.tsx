'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { bulkTag, bulkUpdateField, softDelete } from '@/features/bulk-ops/actions'
import type { BulkField } from '@/features/bulk-ops/service'
import type { CustomFieldDef } from '@/features/custom-fields/validate'
import type { Tag } from '@/features/tags/service'
import type { Notice } from './undo-notice'

type Props = {
  entityType: 'contact' | 'company'
  selected: string[]
  tags: Tag[]
  customDefs: CustomFieldDef[]
  isOwner: boolean
  onDone: (notice: Notice) => void
}

/** Appears when rows are selected: add a tag, change one field, delete. */
export function BulkBar({ entityType, selected, tags, customDefs, isOwner, onDone }: Props) {
  const [mode, setMode] = useState<'none' | 'tag' | 'field'>('none')
  const [tagId, setTagId] = useState('')
  const [field, setField] = useState<BulkField>('address.city')
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (selected.length === 0) return null
  const n = selected.length
  const canDelete = n === 1 || isOwner

  function run(fn: () => Promise<{ ok: true; data: { operationId: string } } | { ok: false; error: string }>, message: string) {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) return setError(r.error)
      setMode('none')
      setValue('')
      onDone({ message, operationId: r.data.operationId })
    })
  }

  const fields: { value: BulkField; label: string }[] = [
    { value: 'address.city', label: 'Città' },
    { value: 'address.province', label: 'Provincia' },
    ...customDefs.map(d => ({ value: `custom.${d.key}` as BulkField, label: d.label })),
  ]

  return (
    <div className="space-y-2 rounded-md border bg-muted/40 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="px-1 text-sm font-medium">{n === 1 ? '1 selezionato' : `${n} selezionati`}</span>
        <Button size="sm" variant={mode === 'tag' ? 'secondary' : 'outline'} onClick={() => setMode(mode === 'tag' ? 'none' : 'tag')}>
          Aggiungi etichetta
        </Button>
        <Button size="sm" variant={mode === 'field' ? 'secondary' : 'outline'} onClick={() => setMode(mode === 'field' ? 'none' : 'field')}>
          Modifica un campo
        </Button>
        <Button
          size="sm"
          variant="destructive"
          disabled={!canDelete || pending}
          title={canDelete ? undefined : 'Solo il titolare può eliminare più righe insieme'}
          onClick={() => {
            if (confirm(`Spostare ${n === 1 ? 'questa riga' : `queste ${n} righe`} nel cestino? Potrai recuperarle per 30 giorni.`)) {
              run(() => softDelete(entityType, selected), n === 1 ? 'Spostato nel cestino.' : `${n} righe spostate nel cestino.`)
            }
          }}
        >
          Elimina
        </Button>
      </div>
      {mode === 'tag' && (
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Etichetta" className="h-8 rounded-md border bg-background px-2 text-sm" value={tagId} onChange={e => setTagId(e.target.value)}>
            <option value="">Scegli un’etichetta</option>
            {tags.map(t => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            disabled={!tagId || pending}
            onClick={() =>
              run(async () => {
                const r = await bulkTag(entityType, selected, tagId)
                return r
              }, `Etichetta aggiunta a ${n === 1 ? '1 riga' : `${n} righe`}.`)
            }
          >
            Applica
          </Button>
          {tags.length === 0 && <span className="text-sm text-muted-foreground">Crea prima un’etichetta dalle impostazioni.</span>}
        </div>
      )}
      {mode === 'field' && (
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Campo" className="h-8 rounded-md border bg-background px-2 text-sm" value={field} onChange={e => setField(e.target.value as BulkField)}>
            {fields.map(f => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <Input aria-label="Nuovo valore" className="h-8 max-w-56" placeholder="Nuovo valore" value={value} onChange={e => setValue(e.target.value)} />
          <Button size="sm" disabled={pending} onClick={() => run(() => bulkUpdateField(entityType, selected, field, value), `${n === 1 ? '1 riga modificata' : `${n} righe modificate`}.`)}>
            Applica
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
