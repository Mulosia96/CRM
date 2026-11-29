'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { openBillingPortal } from '@/features/billing/actions'

/** "Gestisci pagamento e ricevute": card, PayPal or bank account, plan changes, cancellation and receipts. */
export function PortalButton() {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null)
            const r = await openBillingPortal()
            if (r.ok) window.location.assign(r.data.url)
            else setError(r.error)
          })
        }
      >
        Gestisci pagamento e ricevute
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
