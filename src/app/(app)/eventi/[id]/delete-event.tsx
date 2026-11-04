'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { deleteEvent } from '@/features/events/actions'

/** The campaigns of the event stay; only the event and its list of people go. */
export function DeleteEvent({ id }: { id: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() => {
        if (!confirm('Eliminare l’evento? Le campagne restano, le persone restano nei contatti.')) return
        startTransition(async () => {
          const r = await deleteEvent(id)
          if (r.ok) router.push('/eventi')
          else alert(r.error)
        })
      }}
    >
      Elimina l’evento
    </Button>
  )
}
