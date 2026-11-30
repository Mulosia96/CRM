'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Send } from 'lucide-react'
import { HELP_CHAT_KEY, type HelpChatHandoff } from '@/components/ai/help-handoff'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { askHelp } from '@/features/ai/actions'
import type { HelpLink, SeriousCategory } from '@/features/ai/tasks/help'

type Turn = { role: 'user' | 'assistant'; text: string; links?: HelpLink[]; serious?: SeriousCategory | null }

const SEVERITY: Record<SeriousCategory, HelpChatHandoff['severity']> = {
  data: 'blocking',
  login: 'blocking',
  emails: 'blocking',
  payments: 'problem',
  privacy: 'problem',
  person_request: 'problem',
}

const SERIOUS_TEXT = 'Questa è una cosa da far vedere a una persona: passo la richiesta a Simone, ti risponde entro un giorno lavorativo. Controlla il messaggio e invialo.'

export function HelpChat({ from }: { from: string | null }) {
  const router = useRouter()
  const [turns, setTurns] = useState<Turn[]>([])
  const [question, setQuestion] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const ticketHref = `/assistenza/nuova${from ? `?da=${encodeURIComponent(from)}` : ''}`

  const handOff = (all: Turn[], category: SeriousCategory) => {
    const message = all
      .map(t => `${t.role === 'user' ? 'Io' : 'Aiuto'}: ${t.text}`)
      .join('\n\n')
      .slice(-4800)
    try {
      sessionStorage.setItem(HELP_CHAT_KEY, JSON.stringify({ severity: SEVERITY[category], message } satisfies HelpChatHandoff))
    } catch {}
    const params = new URLSearchParams({ chat: '1', ...(from && { da: from }) })
    router.push(`/assistenza/nuova?${params}`)
  }

  return (
    <div className="space-y-4">
      {turns.length > 0 && (
        <ol aria-label="Conversazione" aria-live="polite" className="space-y-3">
          {turns.map((t, i) => (
            <li key={i} className={t.role === 'user' ? 'ml-8 rounded-xl bg-muted p-3 text-sm' : 'mr-8 space-y-2 rounded-xl border bg-card p-3 text-sm'}>
              <span className="sr-only">{t.role === 'user' ? 'Tu: ' : 'Aiuto: '}</span>
              <p className="whitespace-pre-line">{t.serious ? SERIOUS_TEXT : t.text}</p>
              {t.links && t.links.length > 0 && (
                <ul className="space-y-1">
                  {t.links.map(l => (
                    <li key={l.href}>
                      <Link href={l.href} className="text-primary underline underline-offset-4">
                        {l.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {t.serious && (
                <Button size="sm" onClick={() => handOff(turns.slice(0, i + 1), t.serious!)}>
                  Apri la segnalazione
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
      <form
        className="space-y-2 rounded-xl border bg-card p-4"
        onSubmit={e => {
          e.preventDefault()
          const q = question.trim()
          if (!q) return
          setError(null)
          start(async () => {
            const history = turns.map(t => ({ role: t.role, text: t.text }))
            const r = await askHelp({ question: q, page: from, history })
            if (!r.ok) return setError(r.error)
            const next: Turn[] = [...turns, { role: 'user', text: q }, { role: 'assistant', text: r.data.answer, links: r.data.links, serious: r.data.serious }]
            setTurns(next)
            setQuestion('')
            if (r.data.serious) handOff(next, r.data.serious)
          })
        }}
      >
        <Label htmlFor="help-question">La tua domanda</Label>
        <Textarea
          id="help-question"
          rows={3}
          maxLength={1000}
          value={question}
          placeholder="Per esempio: come esporto i contatti di Milano?"
          onChange={e => setQuestion(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={pending || !question.trim()}>
            <Send aria-hidden />
            {pending ? 'Sto cercando…' : 'Chiedi'}
          </Button>
          <Button variant="outline" nativeButton={false} render={<Link href={ticketHref} />}>
            Scrivi all’assistenza
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
    </div>
  )
}
