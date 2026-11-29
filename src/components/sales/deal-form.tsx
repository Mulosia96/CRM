'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createDeal, findBusinesses, findPeople, updateDeal } from '@/features/sales/deal-actions'
import { parseEuroToCents } from '@/lib/money'
import { RecordPicker, type Picked } from './record-picker'

export type DealFormValues = {
  title: string
  valueCents: number
  expectedCloseOn: string | null
  ownerUserId: string | null
  contact: Picked | null
  company: Picked | null
  pipelineId?: string
}

const centsToText = (c: number) => (c ? (c / 100).toLocaleString('it-IT', { minimumFractionDigits: c % 100 ? 2 : 0 }) : '')

export function DealForm({
  dealId,
  initial,
  members,
  pipelines,
}: {
  dealId?: string
  initial: DealFormValues
  members: { userId: string; email: string }[]
  pipelines: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [title, setTitle] = useState(initial.title)
  const [value, setValue] = useState(centsToText(initial.valueCents))
  const [closeOn, setCloseOn] = useState(initial.expectedCloseOn ?? '')
  const [owner, setOwner] = useState(initial.ownerUserId ?? '')
  const [contact, setContact] = useState(initial.contact)
  const [company, setCompany] = useState(initial.company)
  const [pipelineId, setPipelineId] = useState(initial.pipelineId ?? pipelines[0]?.id ?? '')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const cents = value.trim() ? parseEuroToCents(value) : 0
    if (cents === null) return setError('Scrivi il valore in euro, per esempio 1.200 o 1200,50')
    const input = {
      title,
      valueCents: cents,
      expectedCloseOn: closeOn || null,
      ownerUserId: owner || null,
      contactId: contact?.id ?? null,
      companyId: company?.id ?? null,
      ...(dealId ? {} : { pipelineId }),
    }
    startTransition(async () => {
      if (dealId) {
        const r = await updateDeal(dealId, input)
        if (!r.ok) return setError(r.error)
        router.push(`/trattative/${dealId}`)
      } else {
        const r = await createDeal(input)
        if (!r.ok) return setError(r.error)
        router.push(`/trattative/${r.data.id}`)
      }
    })
  }

  return (
    <form onSubmit={submit} className="max-w-xl space-y-4">
      <div className="space-y-2">
        <Label htmlFor="deal-title">Titolo</Label>
        <Input
          id="deal-title"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="Per esempio “Cucina su misura Rossi”"
          required
          maxLength={160}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="deal-value">Valore (€, IVA esclusa)</Label>
          <Input id="deal-value" inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} placeholder="0" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="deal-close">Chiusura prevista</Label>
          <Input id="deal-close" type="date" value={closeOn} onChange={e => setCloseOn(e.target.value)} />
        </div>
      </div>
      <RecordPicker label="Persona" placeholder="Cerca per nome, email o telefono (facoltativo)" value={contact} onChange={setContact} find={findPeople} />
      <RecordPicker label="Azienda" placeholder="Cerca per nome o partita IVA (facoltativo)" value={company} onChange={setCompany} find={findBusinesses} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="deal-owner">Responsabile</Label>
          <select
            id="deal-owner"
            className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm"
            value={owner}
            onChange={e => setOwner(e.target.value)}
          >
            <option value="">Nessuno</option>
            {members.map(m => (
              <option key={m.userId} value={m.userId}>
                {m.email}
              </option>
            ))}
          </select>
        </div>
        {!dealId && pipelines.length > 1 && (
          <div className="space-y-2">
            <Label htmlFor="deal-pipeline">Percorso di vendita</Label>
            <select
              id="deal-pipeline"
              className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm"
              value={pipelineId}
              onChange={e => setPipelineId(e.target.value)}
            >
              {pipelines.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {dealId ? 'Salva la trattativa' : 'Crea la trattativa'}
      </Button>
    </form>
  )
}
