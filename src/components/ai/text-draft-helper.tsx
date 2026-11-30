'use client'

import { useState, useTransition } from 'react'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { draftQuoteReminder, draftReply, noteDraftUsed } from '@/features/ai/actions'

type Target = { kind: 'reply'; contactId: string } | { kind: 'quote'; quoteId: string }

/** "Fatti aiutare" inside the dialogs that send one email (plan tappa 9, Task 5): the draft fills the message, nothing leaves. */
export function TextDraftHelper({ target, onDraft }: { target: Target; onDraft: (d: { subject: string; text: string }) => void }) {
  const [open, setOpen] = useState(false)
  const [brief, setBrief] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const id = `ai-helper-${target.kind}`
  if (!open)
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Sparkles aria-hidden />
        {target.kind === 'quote' ? 'Fatti aiutare con un sollecito' : 'Fatti aiutare'}
      </Button>
    )
  const run = () =>
    start(async () => {
      setError(null)
      const r = target.kind === 'quote' ? await draftQuoteReminder(target.quoteId, brief) : await draftReply(target.contactId, brief)
      if (!r.ok) return setError(r.error)
      onDraft(r.data)
      void noteDraftUsed(target.kind)
      setOpen(false)
    })
  return (
    <div className="space-y-1.5 rounded-lg border p-3">
      <Label htmlFor={id}>{target.kind === 'quote' ? 'Vuoi aggiungere qualcosa? (facoltativo)' : 'Cosa vuoi dire?'}</Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={id}
          value={brief}
          maxLength={1000}
          placeholder={target.kind === 'quote' ? 'Per esempio: possiamo iniziare a gennaio' : 'Per esempio: confermare l’appuntamento di giovedì alle 10'}
          onChange={e => setBrief(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (target.kind === 'quote' || brief.trim()) run()
            }
          }}
        />
        <Button type="button" disabled={pending || (target.kind === 'reply' && !brief.trim())} onClick={run}>
          {pending ? 'Sto scrivendo…' : 'Scrivi la bozza'}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">La bozza prende il posto del messaggio: controllala prima di mandarla. Usa 1 credito IA.</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
