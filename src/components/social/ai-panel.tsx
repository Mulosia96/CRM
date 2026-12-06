'use client'

import { useState, useTransition } from 'react'
import { Sparkles, Wand2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { SocialChannel } from '@/db/schema/social'
import { adaptPost, writePost } from '@/features/ai/actions'
import { channelLabel } from '@/features/social/channels'

type Proposal = { text: string; hashtags: string[] }

const withTags = (p: Proposal) => (p.hashtags.length ? `${p.text}\n\n${p.hashtags.map(h => `#${h}`).join(' ')}` : p.text)

/** "Scrivimi il post" and "Adatta agli altri canali" (tappa 16, Task 4): proposals only, the person chooses. */
export function SocialAiPanel({
  channels,
  body,
  onUse,
  onAdapt,
}: {
  channels: SocialChannel[]
  body: string
  onUse: (text: string) => void
  onAdapt: (texts: Partial<Record<SocialChannel, string>>) => void
}) {
  const [open, setOpen] = useState(false)
  const [topic, setTopic] = useState('')
  const [length, setLength] = useState<'breve' | 'media' | 'lunga'>('media')
  const [proposals, setProposals] = useState<Proposal[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const others = channels.filter(c => c !== 'altro')

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Sparkles aria-hidden />
        Scrivimi il post
      </Button>
      {others.length > 1 && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending || !body.trim()}
          onClick={() =>
            start(async () => {
              setError(null)
              setNote(null)
              const r = await adaptPost({ text: body, to: others })
              if (!r.ok) return setError(r.error)
              onAdapt(r.data)
              setNote(
                `Fatto: ${Object.keys(r.data)
                  .map(c => channelLabel(c as SocialChannel))
                  .join(', ')} hanno ora il loro testo. Controllali nelle schede qui sopra.`,
              )
            })
          }
        >
          <Wand2 aria-hidden />
          Adatta agli altri canali
        </Button>
      )}
      <span className="text-xs text-muted-foreground">1 credito IA</span>
      {note && (
        <p role="status" className="w-full text-sm">
          {note}
        </p>
      )}
      {error && !open && (
        <p role="alert" className="w-full text-sm text-destructive">
          {error}
        </p>
      )}
      <Dialog open={open} onOpenChange={o => (setOpen(o), o || setProposals(null))}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Scrivi il post con l’assistente</DialogTitle>
            <DialogDescription>
              Ti propone tre testi nel tono della tua attività, con gli hashtag. Quello che scegli entra nel post e lo puoi cambiare.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={e => {
              e.preventDefault()
              setError(null)
              start(async () => {
                const r = await writePost({ topic, channels, length })
                if (!r.ok) return setError(r.error)
                setProposals(r.data)
              })
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="ai-topic">Di cosa parla il post?</Label>
              <Textarea
                id="ai-topic"
                rows={3}
                maxLength={600}
                value={topic}
                placeholder="Per esempio: Black Friday, 20% su tutti i tagliandi fino a domenica"
                onChange={e => setTopic(e.target.value)}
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
            <Button type="submit" disabled={pending || !topic.trim()}>
              <Sparkles aria-hidden />
              {pending ? 'Sto scrivendo…' : proposals ? 'Altre proposte' : 'Proponi'}
            </Button>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </form>
          {proposals && (
            <ol className="space-y-3" aria-label="Proposte">
              {proposals.map((p, i) => (
                <li key={i} className="space-y-2 rounded-lg border p-3">
                  <p className="text-sm whitespace-pre-wrap">{withTags(p)}</p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      onUse(withTags(p))
                      setOpen(false)
                      setProposals(null)
                    }}
                  >
                    Usa questa
                    <span className="sr-only"> (proposta {i + 1})</span>
                  </Button>
                </li>
              ))}
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
