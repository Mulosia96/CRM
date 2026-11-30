'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Camera, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { readCard, saveCard } from '@/features/ai/actions'
import type { CardData } from '@/features/ai/tasks/contacts'

const FIELDS: { key: keyof CardData; label: string; type?: string }[] = [
  { key: 'first_name', label: 'Nome' },
  { key: 'last_name', label: 'Cognome' },
  { key: 'email', label: 'Email', type: 'email' },
  { key: 'phone', label: 'Telefono', type: 'tel' },
  { key: 'street', label: 'Indirizzo' },
  { key: 'city', label: 'Città' },
  { key: 'zip', label: 'CAP' },
  { key: 'province', label: 'Provincia' },
]

export function CardReader() {
  const router = useRouter()
  const [card, setCard] = useState<CardData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reading, startRead] = useTransition()
  const [saving, startSave] = useTransition()
  const set = (k: keyof CardData, v: string) => setCard(c => (c ? { ...c, [k]: v } : c))

  return (
    <div className="space-y-4">
      <form
        className="space-y-2 rounded-xl border bg-card p-4"
        onSubmit={e => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          setError(null)
          startRead(async () => {
            const r = await readCard(form)
            if (!r.ok) return setError(r.error)
            setCard(r.data)
          })
        }}
      >
        <Label htmlFor="card-photo">Foto del biglietto</Label>
        <input id="card-photo" name="foto" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required className="block text-sm" aria-describedby="card-hint" />
        <p id="card-hint" className="text-xs text-muted-foreground">
          JPEG, PNG o WebP, al massimo 5 MB. Usa 1 credito IA.
        </p>
        <Button type="submit" disabled={reading}>
          <Camera aria-hidden />
          {reading ? 'Sto leggendo…' : 'Leggi il biglietto'}
        </Button>
        {error && !card && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>

      {card && (
        <form
          aria-labelledby="card-check"
          className="space-y-4 rounded-xl border bg-card p-4"
          onSubmit={e => {
            e.preventDefault()
            setError(null)
            startSave(async () => {
              const r = await saveCard({
                contact: {
                  firstName: card.first_name,
                  lastName: card.last_name,
                  email: card.email,
                  phone: card.phone,
                  address: { street: card.street, city: card.city, zip: card.zip, province: card.province },
                  notes: card.notes,
                },
                company: card.company.trim() ? { name: card.company, role: card.job_title, website: card.website, vat: card.vat } : null,
              })
              if (!r.ok) return setError(r.error)
              router.push(`/contatti/${r.data.id}`)
            })
          }}
        >
          <div className="space-y-1">
            <h2 id="card-check" className="flex items-center gap-2 text-lg font-semibold">
              <Sparkles aria-hidden className="size-4" /> Controlla i dati
            </h2>
            <p className="text-sm text-muted-foreground">L’assistente può sbagliare a leggere: correggi quello che non va prima di salvare.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map(f => (
              <div key={f.key} className="space-y-1">
                <Label htmlFor={`card-${f.key}`}>{f.label}</Label>
                <Input id={`card-${f.key}`} type={f.type ?? 'text'} value={card[f.key]} onChange={e => set(f.key, e.target.value)} />
              </div>
            ))}
          </div>
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-medium">Azienda</legend>
            <div className="space-y-1">
              <Label htmlFor="card-company">Nome dell’azienda</Label>
              <Input id="card-company" value={card.company} onChange={e => set('company', e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="card-vat">Partita IVA dell’azienda</Label>
              <Input id="card-vat" value={card.vat} onChange={e => set('vat', e.target.value)} aria-describedby="card-vat-help" />
              <p id="card-vat-help" className="text-xs text-muted-foreground">
                Serve se l’azienda non è ancora nel CRM. Per un’azienda estera scrivila con il Paese davanti, per esempio DE123456789.
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="card-job_title">Ruolo</Label>
              <Input id="card-job_title" value={card.job_title} onChange={e => set('job_title', e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="card-website">Sito</Label>
              <Input id="card-website" value={card.website} onChange={e => set('website', e.target.value)} />
            </div>
          </fieldset>
          <div className="space-y-1">
            <Label htmlFor="card-notes">Note</Label>
            <Textarea id="card-notes" rows={3} value={card.notes} onChange={e => set('notes', e.target.value)} />
          </div>
          <p className="text-xs text-muted-foreground">Il contatto viene salvato senza consenso alle email promozionali: se te lo ha dato, aggiungilo dalla sua scheda.</p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? 'Sto salvando…' : 'Salva il contatto'}
            </Button>
            <Button type="button" variant="outline" onClick={() => setCard(null)}>
              Annulla
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
