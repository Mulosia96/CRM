'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { EventType } from '@/db/schema'
import { createEvent, updateEvent } from '@/features/events/actions'

type Values = { name: string; type: EventType; startsOn: string; endsOn: string; place: string; notes: string }

/** Name, kind, dates and place of an event: new, or changed from its page. */
export function EventForm({ id, initial }: { id?: string; initial?: Values }) {
  const router = useRouter()
  const [v, setV] = useState<Values>(initial ?? { name: '', type: 'promo', startsOn: '', endsOn: '', place: '', notes: '' })
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, startTransition] = useTransition()
  const set = (patch: Partial<Values>) => {
    setSaved(false)
    setV(prev => ({ ...prev, ...patch }))
  }

  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={e => {
        e.preventDefault()
        startTransition(async () => {
          const input = { ...v, endsOn: v.endsOn || v.startsOn }
          if (id) {
            const r = await updateEvent(id, input)
            if (!r.ok) return setError(r.error)
            setError(null)
            setSaved(true)
            router.refresh()
          } else {
            const r = await createEvent(input)
            if (!r.ok) return setError(r.error)
            router.push(`/eventi/${r.data.id}`)
          }
        })
      }}
    >
      <div className="grid gap-1 sm:col-span-2">
        <Label htmlFor="event-name">Nome</Label>
        <Input id="event-name" value={v.name} onChange={e => set({ name: e.target.value })} required maxLength={200} />
      </div>
      <fieldset className="grid gap-1 sm:col-span-2">
        <legend className="mb-1 text-sm font-medium">Tipo</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {(
            [
              ['promo', 'Promozione (anniversario, Black Friday…)'],
              ['live', 'Evento dal vivo (fiera, serata…)'],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex items-center gap-2">
              <input type="radio" name="event-type" value={value} checked={v.type === value} onChange={() => set({ type: value })} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-1">
        <Label htmlFor="event-start">Inizio</Label>
        <Input id="event-start" type="date" value={v.startsOn} onChange={e => set({ startsOn: e.target.value })} required />
      </div>
      <div className="grid gap-1">
        <Label htmlFor="event-end">Fine</Label>
        <Input id="event-end" type="date" value={v.endsOn} min={v.startsOn || undefined} onChange={e => set({ endsOn: e.target.value })} />
      </div>
      <div className="grid gap-1 sm:col-span-2">
        <Label htmlFor="event-place">Luogo</Label>
        <Input id="event-place" value={v.place} onChange={e => set({ place: e.target.value })} maxLength={200} />
      </div>
      <div className="grid gap-1 sm:col-span-2">
        <Label htmlFor="event-notes">Note</Label>
        <Textarea id="event-notes" value={v.notes} onChange={e => set({ notes: e.target.value })} rows={3} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {id ? 'Salva' : 'Crea l’evento'}
        </Button>
        {saved && (
          <span role="status" className="text-sm text-muted-foreground">
            Salvato.
          </span>
        )}
      </div>
    </form>
  )
}
