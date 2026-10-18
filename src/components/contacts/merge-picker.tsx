'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { findContacts, mergeContacts } from '@/features/contacts/actions'

/** "Unisci con un doppione": the chosen contact is merged into this one (undoable from the trash page). */
export function MergePicker({ keepId }: { keepId: string }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [matches, setMatches] = useState<{ id: string; label: string }[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (q.trim().length < 2) return
    const id = setTimeout(async () => {
      const r = await findContacts(q, keepId)
      if (r.ok) setMatches(r.data)
    }, 250)
    return () => clearTimeout(id)
  }, [q, keepId])

  return (
    <section className="space-y-2">
      <Label htmlFor="merge-search" className="font-medium">
        Unisci con un doppione
      </Label>
      <Input id="merge-search" placeholder="Cerca il contatto doppio" value={q} onChange={e => setQ(e.target.value)} />
      {q.trim().length >= 2 && (
        <ul className="space-y-1">
          {matches.length === 0 && <li className="text-sm text-muted-foreground">Nessun contatto trovato.</li>}
          {matches.map(m => (
            <li key={m.id}>
              <Button
                variant="outline"
                size="sm"
                className="h-auto max-w-full justify-start text-left whitespace-normal"
                disabled={pending}
                onClick={() => {
                  if (!confirm(`Unire “${m.label}” a questo contatto? L’altro andrà nel cestino. Potrai annullare dal cestino.`)) return
                  setError(null)
                  startTransition(async () => {
                    const r = await mergeContacts(keepId, m.id)
                    if (!r.ok) return setError(r.error)
                    setQ('')
                    setMatches([])
                    router.refresh()
                  })
                }}
              >
                {m.label}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">I dati mancanti, le etichette, le aziende e la cronologia dell’altro contatto passano a questo.</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
