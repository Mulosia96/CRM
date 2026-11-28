'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Pause, Play, Power, PowerOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { AutomationStatus } from '@/db/schema'
import { setAutomationState } from '@/features/automations/actions'

const people = (n: number) => (n === 1 ? '1 persona' : `${n.toLocaleString('it-IT')} persone`)

/** Switch on (through its summary), pause, resume, switch off: only for who has the permission to send. */
export function StateControls({ id, status, inside }: { id: string; status: AutomationStatus; inside: number }) {
  const router = useRouter()
  const [confirmOff, setConfirmOff] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const run = (to: 'pause' | 'resume' | 'off') =>
    startTransition(async () => {
      setError(null)
      const r = await setAutomationState(id, to)
      if (!r.ok) return setError(r.error)
      setConfirmOff(false)
      router.refresh()
    })

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {(status === 'draft' || status === 'off') && (
          <Button nativeButton={false} render={<Link href={`/automazioni/${id}/accendi`} />}>
            <Power aria-hidden />
            {status === 'off' ? 'Riaccendi' : 'Accendi'}
          </Button>
        )}
        {status === 'active' && (
          <Button variant="outline" disabled={pending} onClick={() => run('pause')}>
            <Pause aria-hidden />
            Metti in pausa
          </Button>
        )}
        {status === 'paused' && (
          <Button disabled={pending} onClick={() => run('resume')}>
            <Play aria-hidden />
            Riprendi
          </Button>
        )}
        {(status === 'active' || status === 'paused') && (
          <Button variant="outline" disabled={pending} onClick={() => setConfirmOff(true)}>
            <PowerOff aria-hidden />
            Spegni
          </Button>
        )}
      </div>
      {confirmOff && (
        <div role="alertdialog" aria-labelledby="off-title" className="max-w-md space-y-2 rounded-xl border border-warning/60 bg-warning/10 p-3 text-sm">
          <p id="off-title" className="font-medium">
            Spegni l’automazione?
          </p>
          <p>
            {inside > 0
              ? `${people(inside)} ${inside === 1 ? 'è dentro ed esce' : 'sono dentro ed escono'}: non ricevono più le email dei passi successivi.`
              : 'Ora non c’è nessuno dentro.'}{' '}
            Non entra più nessuno. Puoi riaccenderla dopo, ripassando dal riepilogo.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={pending} onClick={() => run('off')}>
              Sì, spegni
            </Button>
            <Button variant="outline" disabled={pending} onClick={() => setConfirmOff(false)}>
              Annulla
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
