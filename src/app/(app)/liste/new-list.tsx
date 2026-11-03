'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createList } from '@/features/mailing-lists/actions'

/** "Nuova lista": empty, or from a segment (snapshot of today, or linked: who enters the segment later enters too). */
export function NewList({ segments }: { segments: { id: string; name: string }[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [segmentId, setSegmentId] = useState('')
  const [mode, setMode] = useState<'snapshot' | 'linked'>('linked')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (!open)
    return (
      <Button onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Nuova lista
      </Button>
    )

  return (
    <form
      className="w-full space-y-3 rounded-xl border bg-card p-4"
      onSubmit={e => {
        e.preventDefault()
        setError(null)
        startTransition(async () => {
          const r = await createList({ name, segmentId: segmentId || undefined, mode })
          if (!r.ok) return setError(r.error)
          router.push(`/liste/${r.data.id}`)
        })
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="list-name">Nome della lista</Label>
        <Input id="list-name" value={name} onChange={e => setName(e.target.value)} placeholder="es. Newsletter" required />
      </div>
      {segments.length > 0 && (
        <div className="space-y-1">
          <Label htmlFor="list-segment">Parti da un segmento (facoltativo)</Label>
          <select
            id="list-segment"
            className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm"
            value={segmentId}
            onChange={e => setSegmentId(e.target.value)}
          >
            <option value="">Lista vuota</option>
            {segments.map(s => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {segmentId && (
        <fieldset className="space-y-1 text-sm">
          <legend className="mb-1 text-muted-foreground">Chi entra nel segmento dopo</legend>
          <label className="flex items-start gap-2">
            <input type="radio" name="mode" checked={mode === 'linked'} onChange={() => setMode('linked')} className="mt-1" />
            <span>Entra anche nella lista (collegata). Chi esce dal segmento resta nella lista.</span>
          </label>
          <label className="flex items-start gap-2">
            <input type="radio" name="mode" checked={mode === 'snapshot'} onChange={() => setMode('snapshot')} className="mt-1" />
            <span>Non entra: la lista è una fotografia di oggi.</span>
          </label>
        </fieldset>
      )}
      <p className="text-sm text-muted-foreground">Entra solo chi ha dato il consenso alle email promozionali.</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          Crea la lista
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Annulla
        </Button>
      </div>
    </form>
  )
}
