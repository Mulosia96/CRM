'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { cancelOrder, completeOrder } from '@/features/orders/actions'

/** Buttons for an order still to be picked up: complete (points credited) or cancel (points spent are returned). */
export function OrderActions({ id }: { id: string }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function run(fn: () => ReturnType<typeof completeOrder>) {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) setError(r.error)
      else router.refresh()
    })
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} onClick={() => run(() => completeOrder(id))}>
          Segna come completato
        </Button>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => {
            if (confirm('Annullare l’ordine? Gli eventuali punti spesi tornano al cliente.')) run(() => cancelOrder(id))
          }}
        >
          Annulla ordine
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
