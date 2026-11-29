'use client'

import { useState, useTransition } from 'react'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { grantSupport, revokeSupport } from '@/features/support/actions'

/** The owner lets the support see the CRM for 24 hours, to solve a problem together (plan tappa 8, Task 8). */
export function SupportAccess({ until }: { until: string | null }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null)
      const r = await fn()
      if (!r.ok) setError(r.error ?? 'Errore')
    })
  return (
    <Panel title="Accesso dell’assistenza">
      {until ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">L’assistenza può vedere e sistemare i dati fino al {until}. Non può esportare né cancellare.</p>
          <Button variant="outline" disabled={pending} onClick={() => run(revokeSupport)}>
            Togli l’accesso
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Se hai chiesto aiuto, puoi far entrare l’assistenza nel tuo CRM per 24 ore. Ogni cosa che fa resta nel registro delle attività.
          </p>
          <Button disabled={pending} onClick={() => run(grantSupport)}>
            Dai accesso all’assistenza per 24 ore
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </Panel>
  )
}
