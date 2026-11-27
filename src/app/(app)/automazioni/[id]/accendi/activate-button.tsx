'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Power } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { activateAutomation } from '@/features/automations/actions'

export function ActivateButton({ id, token }: { id: string; token: string }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button
        size="lg"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await activateAutomation(id, token)
            if (!r.ok) return setError(r.error)
            router.push(`/automazioni/${id}`)
          })
        }
      >
        <Power aria-hidden />
        Accendi l’automazione
      </Button>
    </div>
  )
}
