'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { skipOverAdvice } from '@/features/campaigns/actions'

/** "Togli queste persone dal pubblico" (or put them back): the weekly advice is a choice, never a block. */
export function AdviceToggle({ id, skipping, canEdit }: { id: string; skipping: boolean; canEdit: boolean }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  if (!canEdit) return null
  return (
    <div className="mt-2 space-y-1">
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null)
            const r = await skipOverAdvice(id, !skipping)
            if (!r.ok) return setError(r.error)
            router.refresh()
          })
        }
      >
        {skipping ? 'Rimetti queste persone nel pubblico' : 'Togli queste persone dal pubblico'}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
