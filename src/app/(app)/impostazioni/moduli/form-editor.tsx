'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import type { FormField } from '@/db/schema'
import { createForm, updateForm } from '@/features/sites/actions'

const FIELDS: { key: FormField; label: string }[] = [
  { key: 'name', label: 'Nome e cognome' },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Telefono' },
  { key: 'message', label: 'Messaggio' },
]

export type EditableForm = {
  id?: string
  name: string
  fields: FormField[]
  requireConsentEmail: boolean
  consentText: string
  tagId: string
  listId: string
  successMessage: string
  active: boolean
}

export const EMPTY_FORM: EditableForm = {
  name: '',
  fields: ['name', 'email', 'message'],
  requireConsentEmail: false,
  consentText: 'Acconsento a ricevere email con offerte e novità.',
  tagId: '',
  listId: '',
  successMessage: 'Grazie! Ti ricontatteremo presto.',
  active: true,
}

/** The code to paste in the site: the div where the form appears and our script (no key inside). */
export function Snippet({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="space-y-2">
      <code className="block rounded-md bg-muted p-2 text-xs break-all">{code}</code>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={async () => {
          await navigator.clipboard.writeText(code)
          setCopied(true)
        }}
      >
        <Copy aria-hidden />
        {copied ? 'Codice copiato' : 'Copia il codice'}
      </Button>
    </div>
  )
}

/** Create or edit a form to paste in a site: fields, consent, tag added to whoever writes, thank-you message. */
export function FormEditor({
  initial,
  tags,
  lists = [],
  canManage,
  onDone,
}: {
  initial: EditableForm
  tags: { id: string; name: string }[]
  /** Mailing lists the form can subscribe to (with a confirmation email). */
  lists?: { id: string; name: string }[]
  canManage: boolean
  onDone?: () => void
}) {
  const router = useRouter()
  const [f, setF] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, startTransition] = useTransition()
  const key = initial.id ?? 'nuovo'

  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault()
        setError(null)
        setSaved(false)
        startTransition(async () => {
          const input = { ...f, tagId: f.tagId || null, listId: f.listId || null, consentText: f.consentText || null }
          const r = initial.id ? await updateForm(initial.id, input) : await createForm(input)
          if (!r.ok) return setError(r.error)
          setSaved(true)
          if (!initial.id) setF(EMPTY_FORM)
          router.refresh()
          onDone?.()
        })
      }}
    >
      <fieldset disabled={!canManage || pending} className="space-y-4">
        <div className="space-y-1">
          <Label htmlFor={`${key}-name`}>Nome del modulo</Label>
          <Input id={`${key}-name`} placeholder="Contatti dal sito" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
        </div>
        <div className="space-y-2">
          <span className="text-sm font-medium">Campi</span>
          <div className="flex flex-wrap gap-4">
            {FIELDS.map(field => (
              <label key={field.key} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={f.fields.includes(field.key)}
                  onCheckedChange={v => setF({ ...f, fields: v ? [...f.fields, field.key] : f.fields.filter(x => x !== field.key) })}
                  aria-label={field.label}
                />
                {field.label}
              </label>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${key}-consent`}>Testo del consenso alle email (vuoto = nessuna casella)</Label>
          <Textarea id={`${key}-consent`} value={f.consentText} onChange={e => setF({ ...f, consentText: e.target.value })} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={f.requireConsentEmail}
            onCheckedChange={v => setF({ ...f, requireConsentEmail: v })}
            aria-label="Il consenso è obbligatorio per inviare"
          />
          Il consenso è obbligatorio per inviare (per esempio per l’iscrizione alla newsletter)
        </label>
        <div className="flex flex-wrap gap-4">
          <div className="space-y-1">
            <Label htmlFor={`${key}-tag`}>Etichetta da aggiungere</Label>
            <select
              id={`${key}-tag`}
              className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
              value={f.tagId}
              onChange={e => setF({ ...f, tagId: e.target.value })}
            >
              <option value="">Nessuna</option>
              {tags.map(t => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          {lists.length > 0 && (
            <div className="space-y-1">
              <Label htmlFor={`${key}-list`}>Iscrivi alla lista</Label>
              <select
                id={`${key}-list`}
                className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
                value={f.listId}
                onChange={e => setF({ ...f, listId: e.target.value })}
              >
                <option value="">Nessuna</option>
                {lists.map(l => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              {f.listId && <p className="max-w-64 text-xs text-muted-foreground">Chi dà il consenso riceve un’email per confermare l’iscrizione.</p>}
            </div>
          )}
          <div className="min-w-60 flex-1 space-y-1">
            <Label htmlFor={`${key}-success`}>Messaggio dopo l’invio</Label>
            <Input id={`${key}-success`} value={f.successMessage} onChange={e => setF({ ...f, successMessage: e.target.value })} />
          </div>
        </div>
        {initial.id && (
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={f.active} onCheckedChange={v => setF({ ...f, active: v })} />
            Modulo attivo
          </label>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm font-medium">
          {initial.id ? 'Modulo salvato' : 'Modulo creato'}
        </p>
      )}
      {canManage && (
        <Button type="submit" disabled={pending}>
          {initial.id ? 'Salva modulo' : 'Crea modulo'}
        </Button>
      )}
    </form>
  )
}
