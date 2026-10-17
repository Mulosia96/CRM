'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { softDelete } from '@/features/bulk-ops/actions'

/** Moves one record to the trash (recoverable for 30 days) and goes back to the list. */
export function DeleteRecordButton({ type, id, listHref }: { type: 'contact' | 'company'; id: string; listHref: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() => {
        if (!confirm('Spostare nel cestino? Potrai recuperarlo per 30 giorni.')) return
        startTransition(async () => {
          const r = await softDelete(type, [id])
          if (r.ok) router.push(listHref)
          else alert(r.error)
        })
      }}
    >
      <Trash2 aria-hidden />
      Sposta nel cestino
    </Button>
  )
}
