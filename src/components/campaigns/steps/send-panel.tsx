'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { CalendarClock, Send } from 'lucide-react'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { approveIssue } from '@/features/automations/actions'
import { sendCampaign } from '@/features/campaigns/actions'

/** Send now or at the time chosen in step 4 (Rome). Who cannot send sees who will. */
export function SendPanel({
  id,
  token,
  canSend,
  hasPermission,
  planned,
  issueAt,
}: {
  id: string
  token: string
  /** False also while something is missing. */
  canSend: boolean
  hasPermission: boolean
  /** The time chosen in step 4: Rome time and how it reads. */
  planned: { local: string; label: string } | null
  /** For an issue of a newsletter: when it leaves (it is approved, not sent). */
  issueAt?: string
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const go = (when: { at: 'now' } | { at: string }) =>
    startTransition(async () => {
      setError(null)
      const r = await sendCampaign(id, when, token)
      if (!r.ok) return setError(r.error)
      router.push(`/campagne/${id}`)
    })

  if (issueAt !== undefined) {
    return (
      <Panel title="Approvazione">
        {hasPermission ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Questa uscita della newsletter parte {issueAt}, solo se la approvi.</p>
            <Button
              size="lg"
              className="w-full"
              disabled={!canSend || pending}
              onClick={() =>
                startTransition(async () => {
                  setError(null)
                  const r = await approveIssue(id, token)
                  if (!r.ok) return setError(r.error)
                  router.push(`/campagne/${id}`)
                })
              }
            >
              Approva l’uscita
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">La approva chi ha il permesso di accendere le automazioni. Se nessuno la approva in tempo, salta.</p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </Panel>
    )
  }

  if (!hasPermission)
    return (
      <Panel title="Invio">
        <p className="text-sm text-muted-foreground">La bozza è pronta. La invia chi ha il permesso di inviare le campagne.</p>
      </Panel>
    )

  return (
    <Panel title="Invio">
      <div className="space-y-3">
        {planned ? (
          <Button size="lg" className="w-full" disabled={!canSend || pending} onClick={() => go({ at: planned.local })}>
            <CalendarClock aria-hidden />
            Programma: parte {planned.label}
          </Button>
        ) : (
          <Button size="lg" className="w-full" disabled={!canSend || pending} onClick={() => go({ at: 'now' })}>
            <Send aria-hidden />
            Invia adesso
          </Button>
        )}
        <p className="text-sm text-muted-foreground">Per cambiare quando parte, torna al passo Quando.</p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </Panel>
  )
}
