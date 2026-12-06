'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { deleteList, updateList } from '@/features/mailing-lists/actions'

/** Rename and delete a list, each shown only to roles that may do it. */
export function ListActions({
  id,
  name: initial,
  canRename,
  canDelete,
  usedIn = [],
}: {
  id: string
  name: string
  canRename: boolean
  canDelete: boolean
  /** Where the list is used, said before the delete. */
  usedIn?: string[]
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  return (
    <div className="flex flex-wrap items-center gap-2">
      {editing ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={e => {
            e.preventDefault()
            startTransition(async () => {
              const r = await updateList(id, { name })
              if (!r.ok) return setError(r.error)
              setEditing(false)
              router.refresh()
            })
          }}
        >
          <Input aria-label="Nome della lista" className="w-56" value={name} onChange={e => setName(e.target.value)} />
          <Button type="submit" size="sm" disabled={pending}>
            Salva
          </Button>
        </form>
      ) : (
        canRename && (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            Rinomina
          </Button>
        )
      )}
      {canDelete && (
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            const where = usedIn.length ? `\n\nÈ usata in:\n${usedIn.join('\n')}` : ''
            if (!confirm(`Eliminare la lista “${initial}”? Le persone e i loro consensi restano.${where}`)) return
            startTransition(async () => {
              const r = await deleteList(id)
              if (!r.ok) return setError(r.error)
              router.push('/liste')
            })
          }}
        >
          Elimina la lista
        </Button>
      )}
      {error && (
        <p role="alert" className="w-full text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
