'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { CalendarClock, Send } from 'lucide-react'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { sendCampaign } from '@/features/campaigns/actions'

/** A chosen time ("2026-12-01T22:30", Rome) outside the window of the promotional emails. */
const outside = (local: string, w: { from: number; to: number }) => {
  const hour = Number(local.slice(11, 13))
  return hour < w.from || hour >= w.to
}

/** Send now, or at a day and time (Rome). Who cannot send sees who will. */
export function SendPanel({
  id,
  token,
  canSend,
  hasPermission,
  minLocal,
  window,
}: {
  id: string
  token: string
  canSend: boolean
  hasPermission: boolean
  minLocal: string
  window: { from: number; to: number }
}) {
  const router = useRouter()
  const [at, setAt] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const go = (when: { at: 'now' } | { at: string }) =>
    startTransition(async () => {
      setError(null)
      const r = await sendCampaign(id, when, token)
      if (!r.ok) return setError(r.error)
      router.push(`/campagne/${id}`)
    })

  if (!hasPermission)
    return (
      <Panel title="Invio">
        <p className="text-sm text-muted-foreground">La bozza è pronta. La invia chi ha il permesso di inviare le campagne.</p>
      </Panel>
    )

  return (
    <Panel title="Invio">
      <div className="space-y-4">
        <Button size="lg" className="w-full" disabled={!canSend || pending} onClick={() => go({ at: 'now' })}>
          <Send aria-hidden />
          Invia adesso
        </Button>
        <div className="flex flex-wrap items-end gap-2 border-t pt-4">
          <div className="min-w-48 flex-1 space-y-1">
            <Label htmlFor="send-at">Oppure il giorno e l’ora (ora italiana)</Label>
            <Input id="send-at" type="datetime-local" min={minLocal} value={at} onChange={e => setAt(e.target.value)} />
          </div>
          <Button variant="outline" disabled={!canSend || !at || pending} onClick={() => go({ at })}>
            <CalendarClock aria-hidden />
            Programma
          </Button>
        </div>
        {at && outside(at, window) && (
          <p className="rounded-lg border border-warning/60 bg-warning/10 p-2 text-sm">
            Le email promozionali partono dalle {window.from} alle {window.to}: se la programmi a quest’ora, partirà all’apertura della fascia, alle{' '}
            {window.from}.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </Panel>
  )
}
