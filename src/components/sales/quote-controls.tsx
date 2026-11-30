'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { moveDeal } from '@/features/sales/deal-actions'
import { answerQuote, cancelQuote, createQuote, newQuoteVersion } from '@/features/sales/quote-actions'
import type { QuoteStatus } from '@/db/schema'
import { SendQuoteDialog } from './send-quote-dialog'

/** What can be done with an issued quote: the customer's answer, a new version, cancel. */
export function QuoteControls({
  quoteId,
  status,
  isDraft,
  canEdit,
  canDelete,
  canSend,
  wonStage,
  ai = false,
}: {
  quoteId: string
  status: QuoteStatus
  isDraft: boolean
  canEdit: boolean
  canDelete: boolean
  canSend: boolean
  /** When the quote is accepted and its deal is still open: the stage "won" to offer. */
  wonStage: { dealId: string; stageId: string; dealTitle: string } | null
  /** The assistant can write a reminder (plan tappa 9, Task 5). */
  ai?: boolean
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [pending, startTransition] = useTransition()
  const run = (fn: () => Promise<{ ok: boolean; error?: string } | void>) =>
    startTransition(async () => {
      setError(null)
      const r = await fn()
      if (r && !r.ok) setError(r.error ?? 'Non è stato possibile')
      router.refresh()
    })
  const answerable = ['sent', 'expired', 'accepted', 'rejected'].includes(status)
  const versionable = !isDraft && status !== 'replaced' && status !== 'cancelled'

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {canEdit && answerable && status !== 'accepted' && (
          <Button type="button" size="sm" disabled={pending} onClick={() => run(() => answerQuote(quoteId, 'accepted'))}>
            Il cliente ha accettato
          </Button>
        )}
        {canEdit && answerable && status !== 'rejected' && (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => answerQuote(quoteId, 'rejected'))}>
            Il cliente ha rifiutato
          </Button>
        )}
        {canSend && ['sent', 'expired', 'accepted', 'rejected'].includes(status) && (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setSending(true)}>
            Invia di nuovo per email
          </Button>
        )}
        {canEdit && versionable && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await newQuoteVersion(quoteId)
                if (!r.ok) return setError(r.error)
                router.push(`/trattative/preventivi/${r.data.id}`)
              })
            }
          >
            Nuova versione
          </Button>
        )}
        {((isDraft && canDelete) || (!isDraft && canEdit && status !== 'cancelled' && status !== 'replaced')) && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              if (!confirm(isDraft ? 'Eliminare la bozza?' : 'Annullare il preventivo? Il numero resta, ma il preventivo non vale più.')) return
              startTransition(async () => {
                const r = await cancelQuote(quoteId)
                if (!r.ok) return setError(r.error)
                if (r.data.deleted) router.push('/trattative/preventivi')
                else router.refresh()
              })
            }}
          >
            {isDraft ? 'Elimina la bozza' : 'Annulla il preventivo'}
          </Button>
        )}
      </div>
      {wonStage && status === 'accepted' && canEdit && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/40 p-3 text-sm">
          <span>Segnare come vinta la trattativa “{wonStage.dealTitle}”?</span>
          <Button type="button" size="sm" disabled={pending} onClick={() => run(() => moveDeal(wonStage.dealId, wonStage.stageId))}>
            Sì, è vinta
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {sending && <SendQuoteDialog quoteId={quoteId} isDraft={false} ai={ai} onClose={() => setSending(false)} />}
    </div>
  )
}

/** "Nuovo preventivo" from a deal, a person or a company: makes the draft and opens it. */
export function NewQuoteButton({
  link,
  label = 'Nuovo preventivo',
  variant = 'outline',
}: {
  link: { dealId?: string; contactId?: string; companyId?: string }
  label?: string
  variant?: 'outline' | 'ghost' | 'default'
}) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant={variant}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await createQuote(link)
            if (!r.ok) return setError(r.error)
            router.push(`/trattative/preventivi/${r.data.id}`)
          })
        }
      >
        {label}
      </Button>
      {error && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
    </>
  )
}
