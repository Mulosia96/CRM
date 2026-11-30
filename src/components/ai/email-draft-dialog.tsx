'use client'

import { useState, useTransition } from 'react'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { draftCampaign, noteDraftUsed } from '@/features/ai/actions'
import type { Block, EmailContent } from '@/features/email/blocks'

type Draft = { subject: string; preheader: string; blocks: Block[] }

const KEEP_TOP: Block['type'][] = ['logo']
const KEEP_BOTTOM: Block['type'][] = ['social', 'footer']

/** The chosen draft replaces the body of the email; the logo on top and the social links and footer stay. */
export function applyDraft(content: EmailContent, d: Draft): EmailContent {
  const top = content.blocks.filter(b => KEEP_TOP.includes(b.type))
  const bottom = content.blocks.filter(b => KEEP_BOTTOM.includes(b.type))
  return { subject: d.subject, preheader: d.preheader || undefined, blocks: [...top, ...d.blocks, ...bottom] }
}

const plain = (b: Block) => (b.type === 'heading' ? b.text : b.type === 'text' ? b.html.replace(/<br>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"') : b.type === 'button' ? `[${b.label}]` : '')

/** "Fatti aiutare" in the email editor (plan tappa 9, Task 5): two drafts in the tone of the business. */
export function EmailDraftButton({ kind, content, onApply }: { kind: 'campaign' | 'automation'; content: EmailContent; onApply: (c: EmailContent) => void }) {
  const [open, setOpen] = useState(false)
  const [brief, setBrief] = useState('')
  const [length, setLength] = useState<'breve' | 'media' | 'lunga'>('media')
  const [drafts, setDrafts] = useState<Draft[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const hasText = content.blocks.some(b => b.type === 'heading' || b.type === 'text')
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Sparkles aria-hidden />
        Fatti aiutare
      </Button>
      <Dialog open={open} onOpenChange={o => (setOpen(o), o || setDrafts(null))}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Scrivi l’email con l’assistente</DialogTitle>
            <DialogDescription>Ti propone due bozze nel tono della tua attività. Quella che scegli entra nell’editor e la puoi cambiare. Usa 1 credito IA.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={e => {
              e.preventDefault()
              setError(null)
              start(async () => {
                const r = await draftCampaign({ kind, brief, length })
                if (!r.ok) return setError(r.error)
                setDrafts(r.data)
              })
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="ai-brief">Cosa vuoi dire?</Label>
              <Textarea
                id="ai-brief"
                rows={3}
                maxLength={1000}
                value={brief}
                placeholder="Per esempio: promo di Natale, 10% sui soggiorni di gennaio prenotati entro il 20 dicembre"
                onChange={e => setBrief(e.target.value)}
              />
            </div>
            <fieldset className="flex flex-wrap items-center gap-3 text-sm">
              <legend className="sr-only">Lunghezza</legend>
              <span>Lunghezza:</span>
              {(['breve', 'media', 'lunga'] as const).map(l => (
                <label key={l} className="flex items-center gap-1.5">
                  <input type="radio" name="ai-length" value={l} checked={length === l} onChange={() => setLength(l)} className="accent-primary" />
                  {l[0].toUpperCase() + l.slice(1)}
                </label>
              ))}
            </fieldset>
            <Button type="submit" disabled={pending || !brief.trim()}>
              {pending ? 'Sto scrivendo…' : drafts ? 'Scrivi altre bozze' : 'Scrivi le bozze'}
            </Button>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </form>
          {drafts && (
            <section aria-label="Bozze proposte" className="grid gap-3 md:grid-cols-2">
              {drafts.map((d, i) => (
                <article key={i} className="flex flex-col gap-2 rounded-lg border p-3">
                  <h3 className="font-medium">Bozza {i + 1}</h3>
                  <p className="text-sm">
                    <span className="text-muted-foreground">Oggetto: </span>
                    {d.subject}
                  </p>
                  <div className="flex-1 space-y-1 text-sm whitespace-pre-line">
                    {d.blocks.map(b => (
                      <p key={b.id} className={b.type === 'heading' ? 'font-semibold' : ''}>
                        {plain(b)}
                      </p>
                    ))}
                  </div>
                  <Button
                    type="button"
                    onClick={() => {
                      onApply(applyDraft(content, d))
                      void noteDraftUsed(kind)
                      setOpen(false)
                      setDrafts(null)
                    }}
                  >
                    Usa la bozza {i + 1}
                  </Button>
                </article>
              ))}
              {hasText && <p className="text-xs text-muted-foreground md:col-span-2">La bozza scelta prende il posto del testo che c’è adesso. Ricordati di salvare.</p>}
            </section>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
