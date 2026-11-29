'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { personalizeHome, resetHome } from '@/features/reports/dashboard-actions'

/** "Personalizza": the start page becomes the user's own, with the same tiles to begin with. */
export function PersonalizeButton() {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await personalizeHome()
            if (!r.ok) return setError(r.error)
            router.refresh()
          })
        }
      >
        Personalizza
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  )
}

/** "Torna com'era": back to the usual start page; the saved reports stay. */
export function ResetHomeButton() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <Button
      type="button"
      variant="ghost"
      disabled={pending}
      onClick={() => {
        if (!window.confirm('Tornare alla pagina iniziale di partenza? I riquadri che hai aggiunto spariscono da qui, i report restano.')) return
        startTransition(async () => {
          await resetHome()
          router.refresh()
        })
      }}
    >
      Torna com’era
    </Button>
  )
}
