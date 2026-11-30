'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { deleteSegment, updateSegment } from '@/features/segments/actions'

/** Rename and delete, each shown only to roles that may do it; a segment using data the role cannot see is not deleted from here. */
export function SegmentActions({
  id,
  name: initialName,
  canRename,
  canDelete,
  usedIn = [],
}: {
  id: string
  name: string
  canRename: boolean
  canDelete: boolean
  /** Where the segment is used, said before the delete. */
  usedIn?: string[]
}) {
  const router = useRouter()
  const [name, setName] = useState(initialName)
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <div className="space-y-2 border-t pt-4">
      <div className="flex flex-wrap items-center gap-2">
        {canRename && (
          <>
            <Input aria-label="Nome del segmento" className="max-w-64" value={name} onChange={e => setName(e.target.value)} />
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const r = await updateSegment(id, { name })
                  setMessage(r.ok ? 'Nome salvato.' : r.error)
                })
              }
            >
              Rinomina
            </Button>
          </>
        )}
        {canDelete && (
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => {
              const where = usedIn.length ? `\n\nÈ usato in:\n${usedIn.join('\n')}` : ''
              if (!confirm(`Eliminare il segmento? Le persone e le aziende non vengono toccate.${where}`)) return
              startTransition(async () => {
                const r = await deleteSegment(id)
                if (r.ok) router.push('/segmenti')
                else setMessage(r.error)
              })
            }}
          >
            Elimina segmento
          </Button>
        )}
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </div>
  )
}
