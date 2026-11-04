'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import type { SubscriptionStatus } from '@/db/schema'
import { subscribeToList, unsubscribeFromList } from '@/features/mailing-lists/actions'

const STATUS_LABEL: Record<SubscriptionStatus, string> = { subscribed: 'Iscritto', pending: 'Da confermare', unsubscribed: 'Disiscritto' }

/** "Mailing list" box of a person: in which lists they are, subscribe or take out by hand. */
export function ListsBox({
  contactId,
  lists,
  canEdit,
  hasConsent,
}: {
  contactId: string
  lists: { listId: string; name: string; status: SubscriptionStatus | null }[]
  canEdit: boolean
  hasConsent: boolean
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const run = (fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>) => {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) return setError(r.error ?? 'Non è stato possibile')
      const d = r.data as { added?: number; skippedNoConsent?: number; skippedUnsubscribed?: number } | null
      if (d && d.added === 0)
        setError(
          d.skippedUnsubscribed ? 'Si è disiscritta da questa lista: può rientrare solo dal modulo del sito.' : 'Serve il consenso alle email promozionali.',
        )
      router.refresh()
    })
  }

  return (
    <section aria-labelledby="lists-box" className="space-y-2">
      <h2 id="lists-box" className="font-medium">
        Mailing list
      </h2>
      {lists.length === 0 && <p className="text-sm text-muted-foreground">Ancora nessuna lista.</p>}
      {lists.length > 0 && !hasConsent && <p className="text-sm text-muted-foreground">Senza consenso alle email promozionali non entra in nessuna lista.</p>}
      <ul className="space-y-1">
        {lists.map(l => (
          <li key={l.listId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-sm">
            <span className="min-w-0">
              <span className="block font-medium">{l.name}</span>
              {l.status && <span className="text-muted-foreground">{STATUS_LABEL[l.status]}</span>}
            </span>
            {canEdit && l.status === null && hasConsent && (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                aria-label={`Iscrivi a ${l.name}`}
                onClick={() => run(() => subscribeToList(l.listId, [contactId]))}
              >
                Iscrivi
              </Button>
            )}
            {canEdit && (l.status === 'subscribed' || l.status === 'pending') && (
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                aria-label={`Togli da ${l.name}`}
                onClick={() => run(() => unsubscribeFromList(l.listId, contactId))}
              >
                Togli
              </Button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
