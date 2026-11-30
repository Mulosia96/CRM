'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { Paperclip } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { quoteEmailDefaults, sendQuote } from '@/features/sales/quote-actions'
import { TextDraftHelper } from '@/components/ai/text-draft-helper'

/** "Invia al cliente": the email already written, with the PDF attached; the message can be changed. */
export function SendQuoteDialog({ quoteId, isDraft, onClose, ai = false }: { quoteId: string; isDraft: boolean; onClose: () => void; ai?: boolean }) {
  const router = useRouter()
  const [draft, setDraft] = useState<{ to: string | null; subject: string } | null>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    quoteEmailDefaults(quoteId).then(r => {
      if (!r.ok) return setError(r.error)
      setDraft({ to: r.data.to, subject: r.data.subject })
      setText(r.data.text)
    })
  }, [quoteId])

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Invia il preventivo al cliente</DialogTitle>
          <DialogDescription>
            {isDraft ? 'Il preventivo riceve il numero e da quel momento non cambia più. ' : ''}Le risposte arrivano all’indirizzo della tua attività.
          </DialogDescription>
        </DialogHeader>
        {draft && (
          <div className="space-y-3 text-sm">
            <p>
              <span className="text-muted-foreground">A: </span>
              {draft.to ?? <span className="text-destructive">il cliente non ha un indirizzo email</span>}
            </p>
            <p>
              <span className="text-muted-foreground">Oggetto: </span>
              {draft.subject}
            </p>
            {ai && !isDraft && <TextDraftHelper target={{ kind: 'quote', quoteId }} onDraft={d => setText(d.text)} />}
            <div className="space-y-1.5">
              <Label htmlFor="quote-email-text">Messaggio</Label>
              <Textarea id="quote-email-text" rows={9} value={text} onChange={e => setText(e.target.value)} maxLength={10000} />
            </div>
            <p className="flex items-center gap-1 text-muted-foreground">
              <Paperclip className="size-4" aria-hidden />
              Il PDF del preventivo è allegato.
            </p>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Annulla
          </Button>
          <Button
            type="button"
            disabled={pending || !draft?.to}
            onClick={() =>
              startTransition(async () => {
                setError(null)
                const r = await sendQuote(quoteId, { text })
                if (!r.ok) return setError(r.error)
                onClose()
                router.refresh()
              })
            }
          >
            Invia
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
