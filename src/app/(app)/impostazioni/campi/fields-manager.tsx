'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { CustomObjectType } from '@/db/schema'
import { createCustomField, deleteCustomField, updateCustomField } from '@/features/custom-fields/actions'
import type { CustomFieldRow } from '@/features/custom-fields/service'
import { FIELD_TYPE_LABEL, type CustomFieldType } from '@/features/custom-fields/validate'

const OBJECT_LABEL: Record<'contact' | 'company', string> = { contact: 'Persone', company: 'Aziende' }

function splitOptions(text: string): string[] {
  return text
    .split(',')
    .map(o => o.trim())
    .filter(Boolean)
}

export function FieldsManager({ fields, canEdit }: { fields: CustomFieldRow[]; canEdit: boolean }) {
  const [objectType, setObjectType] = useState<'contact' | 'company'>('contact')
  const [label, setLabel] = useState('')
  const [type, setType] = useState<CustomFieldType>('text')
  const [options, setOptions] = useState('')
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
      {(['contact', 'company'] as const).map(ot => (
        <section key={ot} className="space-y-2">
          <h2 className="font-medium">{OBJECT_LABEL[ot]}</h2>
          {fields.filter(f => f.objectType === ot).length === 0 && <p className="text-sm text-muted-foreground">Nessun campo personalizzato.</p>}
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {fields
              .filter(f => f.objectType === ot)
              .map(f => (
                <FieldRow key={f.id} field={f} canEdit={canEdit} pending={pending} run={run} />
              ))}
          </ul>
        </section>
      ))}

      {canEdit && (
        <form
          className="space-y-3 rounded-xl border bg-card p-4"
          onSubmit={e => {
            e.preventDefault()
            run(
              () => createCustomField({ objectType: objectType as CustomObjectType, label, type, options: splitOptions(options) }),
              () => {
                setLabel('')
                setOptions('')
              },
            )
          }}
        >
          <h2 className="font-medium">Nuovo campo</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="field-object">Per</Label>
              <select
                id="field-object"
                className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm"
                value={objectType}
                onChange={e => setObjectType(e.target.value as 'contact' | 'company')}
              >
                <option value="contact">Persone</option>
                <option value="company">Aziende</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="field-label">Nome del campo</Label>
              <Input id="field-label" value={label} onChange={e => setLabel(e.target.value)} placeholder="es. Allergie" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="field-type">Tipo</Label>
              <select
                id="field-type"
                className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm"
                value={type}
                onChange={e => setType(e.target.value as CustomFieldType)}
              >
                {(Object.keys(FIELD_TYPE_LABEL) as CustomFieldType[]).map(t => (
                  <option key={t} value={t}>
                    {FIELD_TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {type === 'select' && (
            <div className="space-y-2">
              <Label htmlFor="field-options">Opzioni, separate da virgola</Label>
              <Input id="field-options" value={options} onChange={e => setOptions(e.target.value)} placeholder="es. Banco, Sito, Telefono" />
            </div>
          )}
          <Button type="submit" disabled={pending}>
            Aggiungi campo
          </Button>
        </form>
      )}
      {!canEdit && <p className="text-sm text-muted-foreground">Solo il titolare può cambiare i campi.</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

function FieldRow({
  field,
  canEdit,
  pending,
  run,
}: {
  field: CustomFieldRow
  canEdit: boolean
  pending: boolean
  run: (fn: () => Promise<{ ok: boolean; error?: string }>) => void
}) {
  const [label, setLabel] = useState(field.label)
  const [options, setOptions] = useState(field.options.join(', '))
  return (
    <li className="flex flex-wrap items-center gap-2 p-3">
      <Input aria-label="Nome del campo" className="max-w-56" value={label} disabled={!canEdit} onChange={e => setLabel(e.target.value)} />
      <span className="text-sm text-muted-foreground">{FIELD_TYPE_LABEL[field.type]}</span>
      {field.type === 'select' && (
        <Input aria-label="Opzioni" className="max-w-72" value={options} disabled={!canEdit} onChange={e => setOptions(e.target.value)} />
      )}
      {canEdit && (
        <span className="ml-auto flex gap-1">
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => run(() => updateCustomField(field.id, { label, options: splitOptions(options) }))}
          >
            Salva
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => {
              if (confirm(`Eliminare il campo "${field.label}"? I valori già inseriti andranno persi.`)) run(() => deleteCustomField(field.id))
            }}
          >
            Elimina
          </Button>
        </span>
      )}
    </li>
  )
}
