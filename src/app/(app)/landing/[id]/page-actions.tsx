'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { deletePage } from '@/features/landing/actions'

/** Delete a page: asked twice; a published page used by an automation switched on is not deleted (Task 8). */
export function PageActions({ id, name }: { id: string; name: string }) {
  const router = useRouter()
  const [sure, setSure] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <div className="space-y-2 border-t pt-4">
      {sure ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm">Eliminare “{name}”? Il link smette di funzionare e non si torna indietro.</p>
          <Button
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await deletePage(id)
                if (!r.ok) return setError(r.error)
                router.push('/landing')
              })
            }
          >
            Sì, elimina
          </Button>
          <Button type="button" variant="outline" onClick={() => setSure(false)}>
            Annulla
          </Button>
        </div>
      ) : (
        <Button type="button" variant="outline" onClick={() => setSure(true)}>
          <Trash2 aria-hidden />
          Elimina la pagina
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
