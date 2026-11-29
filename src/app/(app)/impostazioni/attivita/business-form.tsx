'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { saveBusiness } from '@/features/accounts/business-actions'
import type { BusinessData } from '@/db/schema'

type Key = Exclude<keyof BusinessData, 'quoteValidityDays'>

const FIELDS: { key: Key; label: string; wide?: boolean; hint?: string; inputMode?: 'numeric' | 'email' | 'tel' }[] = [
  { key: 'legalName', label: 'Ragione sociale', wide: true, hint: 'Se è vuota, sui preventivi va il nome del CRM.' },
  { key: 'vatNumber', label: 'Partita IVA', inputMode: 'numeric' },
  { key: 'taxCode', label: 'Codice fiscale (se diverso)' },
  { key: 'street', label: 'Indirizzo', wide: true },
  { key: 'zip', label: 'CAP', inputMode: 'numeric' },
  { key: 'city', label: 'Comune' },
  { key: 'province', label: 'Provincia (sigla)' },
  { key: 'phone', label: 'Telefono', inputMode: 'tel' },
  { key: 'email', label: 'Email', inputMode: 'email' },
  { key: 'iban', label: 'IBAN', wide: true, hint: 'Se lo scrivi, va in fondo a ogni preventivo.' },
]

export function BusinessForm({ initial, canEdit }: { initial: BusinessData; canEdit: boolean }) {
  const [v, setV] = useState<Record<Key, string>>(() => Object.fromEntries(FIELDS.map(f => [f.key, initial[f.key] ?? ''])) as Record<Key, string>)
  const [terms, setTerms] = useState(initial.quoteTerms ?? '')
  const [days, setDays] = useState(String(initial.quoteValidityDays ?? 30))
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()

  return (
    <form
      className="space-y-6"
      onSubmit={e => {
        e.preventDefault()
        setMsg(null)
        startTransition(async () => {
          const r = await saveBusiness({ ...v, quoteTerms: terms, quoteValidityDays: days ? Number(days) : undefined })
          setMsg(r.ok ? { ok: true, text: 'Dati salvati. Valgono per i prossimi preventivi.' } : { ok: false, text: r.error })
        })
      }}
    >
      <fieldset disabled={!canEdit || pending} className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
        <legend className="px-1 font-medium">Dati dell’attività</legend>
        {FIELDS.map(f => (
          <div key={f.key} className={`space-y-1.5 ${f.wide ? 'sm:col-span-2' : ''}`}>
            <Label htmlFor={`b-${f.key}`}>{f.label}</Label>
            <Input
              id={`b-${f.key}`}
              value={v[f.key]}
              inputMode={f.inputMode}
              onChange={e => setV({ ...v, [f.key]: e.target.value })}
              aria-describedby={f.hint ? `b-${f.key}-hint` : undefined}
            />
            {f.hint && (
              <p id={`b-${f.key}-hint`} className="text-xs text-muted-foreground">
                {f.hint}
              </p>
            )}
          </div>
        ))}
      </fieldset>
      <fieldset disabled={!canEdit || pending} className="space-y-4 rounded-xl border bg-card p-4">
        <legend className="px-1 font-medium">Preventivi</legend>
        <div className="max-w-48 space-y-1.5">
          <Label htmlFor="b-days">Validità (giorni)</Label>
          <Input id="b-days" type="number" min={1} max={365} value={days} onChange={e => setDays(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="b-terms">Condizioni</Label>
          <Textarea
            id="b-terms"
            rows={5}
            value={terms}
            onChange={e => setTerms(e.target.value)}
            placeholder="Per esempio: pagamento a 30 giorni dalla fine dei lavori, acconto del 30% alla conferma."
            aria-describedby="b-terms-hint"
          />
          <p id="b-terms-hint" className="text-xs text-muted-foreground">
            Vanno in ogni nuovo preventivo; in ognuno puoi cambiarle.
          </p>
        </div>
      </fieldset>
      {msg && (
        <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-muted-foreground' : 'text-destructive'}`}>
          {msg.text}
        </p>
      )}
      {canEdit ? (
        <Button type="submit" disabled={pending}>
          Salva
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">Il tuo ruolo può vedere questi dati ma non cambiarli.</p>
      )}
    </form>
  )
}
