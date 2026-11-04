'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { cancelScheduled } from '@/features/campaigns/actions'

/** A scheduled campaign goes back to draft before it leaves. */
export function CancelScheduled({ id }: { id: string }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await cancelScheduled(id)
            if (!r.ok) return setError(r.error)
            router.push(`/campagne/${id}/modifica`)
          })
        }
      >
        Annulla la programmazione
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
