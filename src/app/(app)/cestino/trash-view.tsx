'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { emptyFromTrash, restoreFromTrash, undoOperation } from '@/features/bulk-ops/actions'
import { formatDateTime } from '@/lib/format'

type TrashItem = { id: string; type: 'contact' | 'company'; title: string; deletedAt: string }
type Operation = { id: string; summary: string; createdAt: string; itemCount: number }

export function TrashView({ items, operations, isOwner }: { items: TrashItem[]; operations: Operation[]; isOwner: boolean }) {
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, okText: string) {
    setMessage(null)
    startTransition(async () => {
      const r = await fn()
      setMessage(r.ok ? okText : (r.error ?? 'Errore'))
    })
  }

  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">Nel cestino</h2>
        <p className="text-sm text-muted-foreground">Restano qui 30 giorni, poi vengono cancellati definitivamente.</p>
        <ul className="-mx-4 divide-y border-t">
          {items.length === 0 && <li className="px-4 py-3 text-sm text-muted-foreground">Il cestino è vuoto.</li>}
          {items.map(i => (
            <li key={`${i.type}-${i.id}`} className="flex flex-wrap items-center gap-2 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{i.title}</span>
                <span className="block text-sm text-muted-foreground">
                  {i.type === 'contact' ? 'Contatto' : 'Azienda'} · eliminato il {formatDateTime(i.deletedAt)}
                </span>
              </span>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => restoreFromTrash(i.type, [i.id]), 'Ripristinato.')}>
                Ripristina
              </Button>
              {isOwner && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => {
                    if (confirm(`Eliminare definitivamente “${i.title}”? Non si potrà più recuperare.`)) {
                      run(() => emptyFromTrash(i.type, [i.id]), 'Eliminato definitivamente.')
                    }
                  }}
                >
                  Elimina definitivamente
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">Operazioni recenti</h2>
        <p className="text-sm text-muted-foreground">Import, modifiche e eliminazioni di massa degli ultimi 30 giorni: puoi annullarle.</p>
        <ul className="-mx-4 divide-y border-t">
          {operations.length === 0 && <li className="px-4 py-3 text-sm text-muted-foreground">Nessuna operazione da annullare.</li>}
          {operations.map(o => (
            <li key={o.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{o.summary}</span>
                <span className="block text-sm text-muted-foreground">{formatDateTime(o.createdAt)}</span>
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  if (confirm(`Annullare “${o.summary}”?`)) {
                    startTransition(async () => {
                      const r = await undoOperation(o.id)
                      if (!r.ok) return setMessage(r.error)
                      setMessage(
                        r.data.skipped.length > 0
                          ? `Annullato. ${r.data.skipped.length} righe non sono state toccate perché modificate nel frattempo.`
                          : 'Annullato.',
                      )
                    })
                  }
                }}
              >
                Annulla
              </Button>
            </li>
          ))}
        </ul>
      </section>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </div>
  )
}
