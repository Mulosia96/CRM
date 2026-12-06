'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { RecordPicker, type Picked } from '@/components/sales/record-picker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { ContractFrequency } from '@/db/schema/contracts'
import { createContract, updateContract } from '@/features/contracts/actions'
import { durationMonths, endAfter } from '@/features/contracts/dates'
import { findBusinesses, findPeople } from '@/features/sales/deal-actions'
import { parseEuroToCents } from '@/lib/money'

export type ContractFormValues = {
  title: string
  kind: string
  contact: Picked | null
  company: Picked | null
  valueCents: number
  frequency: ContractFrequency
  signedOn: string | null
  startsOn: string
  endsOn: string | null
  tacitRenewal: boolean
  renewalMonths: number | null
  noticeDays: number
  alertDays: number[]
  noticeAlertDays: number | null
  ownerUserId: string | null
  status: 'draft' | 'active'
  dealId: string | null
  quoteId: string | null
  notes: string | null
}

const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'
const centsToText = (c: number) => (c ? (c / 100).toLocaleString('it-IT', { minimumFractionDigits: c % 100 ? 2 : 0 }) : '')
const int = (v: string) => (v.trim() === '' ? null : Number.parseInt(v, 10))

/** New or changed contract (tappa 14, Task 1): customer, value, dates, renewal and alerts. */
export function ContractForm({
  contractId,
  initial,
  members,
  kinds,
  canActivate = true,
}: {
  contractId?: string
  initial: ContractFormValues
  members: { userId: string; email: string }[]
  kinds: string[]
  /** A contract already active, expired or cancelled keeps its status: the choice is only for new ones and drafts. */
  canActivate?: boolean
}) {
  const router = useRouter()
  const [v, setV] = useState(initial)
  const [value, setValue] = useState(centsToText(initial.valueCents))
  const [months, setMonths] = useState(initial.endsOn ? String(durationMonths(initial.startsOn, initial.endsOn)) : '')
  const [alerts, setAlerts] = useState(initial.alertDays.join(', '))
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const set = (patch: Partial<ContractFormValues>) => setV(x => ({ ...x, ...patch }))

  const setDuration = (m: string) => {
    setMonths(m)
    const n = int(m)
    if (n && n > 0 && n <= 600 && v.startsOn) set({ endsOn: endAfter(v.startsOn, n) })
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const cents = value.trim() ? parseEuroToCents(value) : 0
    if (cents === null) return setError('Scrivi il valore in euro, per esempio 50 o 1.200,50')
    const alertDays = alerts
      .split(/[,;\s]+/)
      .filter(Boolean)
      .map(Number)
    if (alertDays.some(n => !Number.isInteger(n) || n < 1 || n > 365)) return setError('Scrivi i giorni degli avvisi come numeri, per esempio 60, 30')
    const input = {
      title: v.title,
      kind: v.kind,
      contactId: v.contact?.id ?? null,
      companyId: v.company?.id ?? null,
      valueCents: cents,
      frequency: v.frequency,
      signedOn: v.signedOn || null,
      startsOn: v.startsOn,
      endsOn: v.endsOn || null,
      tacitRenewal: v.tacitRenewal,
      renewalMonths: v.renewalMonths,
      noticeDays: v.noticeDays,
      alertDays,
      noticeAlertDays: v.noticeAlertDays,
      ownerUserId: v.ownerUserId || null,
      status: v.status,
      dealId: v.dealId,
      quoteId: v.quoteId,
      notes: v.notes || null,
    }
    startTransition(async () => {
      const r = contractId ? await updateContract(contractId, input) : await createContract(input)
      if (!r.ok) return setError(r.error)
      router.push(`/contratti/${contractId ?? (r.data as { id: string }).id}`)
    })
  }

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-6">
      <fieldset className="space-y-4">
        <legend className="mb-2 font-semibold">Il contratto</legend>
        <div className="space-y-1.5">
          <Label htmlFor="ct-title">Titolo</Label>
          <Input
            id="ct-title"
            value={v.title}
            onChange={e => set({ title: e.target.value })}
            placeholder="Per esempio “Manutenzione caldaia Rossi”"
            required
            maxLength={160}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ct-kind">Tipo</Label>
            <Input id="ct-kind" list="ct-kinds" value={v.kind} onChange={e => set({ kind: e.target.value })} required maxLength={40} />
            <datalist id="ct-kinds">
              {kinds.map(k => (
                <option key={k} value={k} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ct-owner">Responsabile (riceve gli avvisi)</Label>
            <select id="ct-owner" className={selectClass} value={v.ownerUserId ?? ''} onChange={e => set({ ownerUserId: e.target.value || null })}>
              <option value="">Nessuno</option>
              {members.map(m => (
                <option key={m.userId} value={m.userId}>
                  {m.email}
                </option>
              ))}
            </select>
          </div>
        </div>
        <RecordPicker
          label="Persona"
          placeholder="Cerca per nome, email o telefono"
          value={v.contact}
          onChange={contact => set({ contact })}
          find={findPeople}
        />
        <RecordPicker
          label="Azienda"
          placeholder="Cerca per nome o partita IVA"
          value={v.company}
          onChange={company => set({ company })}
          find={findBusinesses}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ct-value">Valore (€, IVA esclusa)</Label>
            <Input id="ct-value" inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} placeholder="0" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ct-frequency">Ogni quanto</Label>
            <select id="ct-frequency" className={selectClass} value={v.frequency} onChange={e => set({ frequency: e.target.value as ContractFrequency })}>
              <option value="month">Al mese</option>
              <option value="year">All’anno</option>
              <option value="once">Una volta sola</option>
            </select>
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-2 font-semibold">Date</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ct-signed">Firmato il</Label>
            <Input id="ct-signed" type="date" value={v.signedOn ?? ''} onChange={e => set({ signedOn: e.target.value || null })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ct-start">Inizia il</Label>
            <Input
              id="ct-start"
              type="date"
              required
              value={v.startsOn}
              onChange={e => {
                const startsOn = e.target.value
                const n = int(months)
                set({ startsOn, ...(n && startsOn ? { endsOn: endAfter(startsOn, n) } : {}) })
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ct-months">Durata in mesi</Label>
            <Input id="ct-months" inputMode="numeric" value={months} onChange={e => setDuration(e.target.value)} placeholder="Per esempio 12" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ct-end">Finisce il (vuoto = senza scadenza)</Label>
            <Input
              id="ct-end"
              type="date"
              value={v.endsOn ?? ''}
              onChange={e => {
                set({ endsOn: e.target.value || null })
                setMonths(e.target.value && v.startsOn && e.target.value >= v.startsOn ? String(durationMonths(v.startsOn, e.target.value)) : '')
              }}
            />
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-2 font-semibold">Rinnovo e avvisi</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" checked={v.tacitRenewal} onChange={e => set({ tacitRenewal: e.target.checked })} />
          Si rinnova da solo se nessuno lo disdice (rinnovo tacito)
        </label>
        {v.tacitRenewal && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ct-notice">Preavviso per la disdetta (giorni prima della fine)</Label>
              <Input id="ct-notice" inputMode="numeric" value={String(v.noticeDays)} onChange={e => set({ noticeDays: int(e.target.value) ?? 0 })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ct-renewal">Ogni rinnovo dura (mesi, vuoto = come il contratto)</Label>
              <Input id="ct-renewal" inputMode="numeric" value={v.renewalMonths ?? ''} onChange={e => set({ renewalMonths: int(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ct-notice-alert">Avviso prima del termine per la disdetta (giorni)</Label>
              <Input id="ct-notice-alert" inputMode="numeric" value={v.noticeAlertDays ?? ''} onChange={e => set({ noticeAlertDays: int(e.target.value) })} />
            </div>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="ct-alerts">Avvisi prima della fine (giorni, separati da una virgola)</Label>
          <Input id="ct-alerts" value={alerts} onChange={e => setAlerts(e.target.value)} placeholder="60, 30" aria-describedby="ct-alerts-help" />
          <p id="ct-alerts-help" className="text-xs text-muted-foreground">
            Il responsabile riceve un’attività e l’email del mattino. Vuoto = nessun avviso.
          </p>
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor="ct-notes">Note</Label>
        <Textarea id="ct-notes" value={v.notes ?? ''} onChange={e => set({ notes: e.target.value })} maxLength={4000} rows={3} />
      </div>

      {canActivate && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Stato</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="ct-status" checked={v.status === 'active'} onChange={() => set({ status: 'active' })} />
            Attivo: è firmato e corre
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="ct-status" checked={v.status === 'draft'} onChange={() => set({ status: 'draft' })} />
            Bozza: non ancora firmato, niente avvisi
          </label>
        </fieldset>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {contractId ? 'Salva il contratto' : 'Crea il contratto'}
      </Button>
    </form>
  )
}
