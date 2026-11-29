'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { deleteDeal, moveDeal } from '@/features/sales/deal-actions'
import { LostReasonDialog } from './lost-reason-dialog'

/** The stage of a deal on its page: a choice of every stage of the pipeline; "lost" asks why. */
export function DealStageControl({
  dealId,
  title,
  stageId,
  stages,
  lostReasons,
}: {
  dealId: string
  title: string
  stageId: string
  stages: { id: string; name: string; kind: 'open' | 'won' | 'lost' }[]
  lostReasons: string[]
}) {
  const router = useRouter()
  const [asking, setAsking] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const go = (to: string, reason?: string) =>
    startTransition(async () => {
      setError(null)
      const r = await moveDeal(dealId, to, reason)
      if (!r.ok) setError(r.error)
      router.refresh()
    })
  return (
    <div className="space-y-2">
      <label className="block space-y-1 text-sm">
        <span className="block text-muted-foreground">Fase</span>
        <select
          className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm"
          value={stageId}
          disabled={pending}
          onChange={e => {
            const to = stages.find(s => s.id === e.target.value)!
            if (to.kind === 'lost') setAsking(to.id)
            else go(to.id)
          }}
        >
          {stages.map(s => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {asking && (
        <LostReasonDialog
          open
          title={title}
          reasons={lostReasons}
          pending={pending}
          onCancel={() => setAsking(null)}
          onConfirm={reason => {
            go(asking, reason)
            setAsking(null)
          }}
        />
      )}
    </div>
  )
}

export function DeleteDealButton({ dealId, title }: { dealId: string; title: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() => {
        if (!confirm(`Eliminare la trattativa “${title}”?`)) return
        startTransition(async () => {
          const r = await deleteDeal(dealId)
          if (r.ok) router.push('/trattative')
        })
      }}
    >
      Elimina
    </Button>
  )
}
