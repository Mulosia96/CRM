'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { addOccasion, deleteOccasion } from '@/features/events/actions'
import type { OwnOccasion } from '@/features/events/own-occasions'

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']

/** The recurring dates of the business: a name, a day and a month. */
export function OccasionsEditor({ occasions, canEdit }: { occasions: OwnOccasion[]; canEdit: boolean }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [day, setDay] = useState('')
  const [month, setMonth] = useState('1')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) return setError(r.error ?? 'Qualcosa non ha funzionato')
      setError(null)
      after?.()
      router.refresh()
    })

  return (
    <div className="space-y-4">
      <ul aria-label="Ricorrenze dell’attività" className="divide-y border-y text-sm">
        {occasions.length === 0 && <li className="py-2.5 text-muted-foreground">Nessuna ricorrenza: aggiungi l’anniversario o il santo patrono del paese.</li>}
        {occasions.map(o => (
          <li key={o.id} className="flex items-center gap-3 py-2.5">
            <span className="flex-1 font-medium">{o.name}</span>
            <span className="text-muted-foreground tabular-nums">
              {o.day} {MONTHS[o.month - 1]}
            </span>
            {canEdit && (
              <Button variant="ghost" size="sm" disabled={pending} aria-label={`Elimina ${o.name}`} onClick={() => run(() => deleteOccasion(o.id))}>
                Elimina
              </Button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={e => {
            e.preventDefault()
            run(
              () => addOccasion({ name, day: Number(day), month: Number(month) }),
              () => {
                setName('')
                setDay('')
              },
            )
          }}
        >
          <div className="grid min-w-48 flex-1 gap-1">
            <Label htmlFor="occasion-name">Nome</Label>
            <Input id="occasion-name" value={name} onChange={e => setName(e.target.value)} required maxLength={100} />
          </div>
          <div className="grid w-20 gap-1">
            <Label htmlFor="occasion-day">Giorno</Label>
            <Input id="occasion-day" type="number" min={1} max={31} value={day} onChange={e => setDay(e.target.value)} required />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="occasion-month">Mese</Label>
            <select
              id="occasion-month"
              value={month}
              onChange={e => setMonth(e.target.value)}
              className="h-9 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" disabled={pending}>
            Aggiungi
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
