'use client'

import { useState, useSyncExternalStore, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { LAST_ERROR_KEY } from '@/components/app-shell/help-menu'
import { createTicket } from '@/features/support/actions'
import { HELP_CHAT_KEY, type HelpChatHandoff } from '@/components/ai/help-handoff'

const SEVERITIES = [
  { key: 'blocking', label: 'Non riesco a lavorare' },
  { key: 'problem', label: 'Qualcosa non va' },
  { key: 'question', label: 'Una domanda' },
] as const

const noSubscribe = () => () => {}
const readHandoff = () => {
  try {
    return sessionStorage.getItem(HELP_CHAT_KEY)
  } catch {
    return null
  }
}

/** A serious case from "Chiedi all'aiuto": the form opens with the conversation and the severity, to check and send. */
export function ChatTicketForm({ from }: { from: string | null }) {
  const raw = useSyncExternalStore(noSubscribe, readHandoff, () => null)
  let initial: HelpChatHandoff | undefined
  try {
    initial = raw ? (JSON.parse(raw) as HelpChatHandoff) : undefined
  } catch {}
  return <TicketForm key={raw ?? ''} from={from} initial={initial} />
}

export function TicketForm({ from, initial }: { from: string | null; initial?: HelpChatHandoff }) {
  const router = useRouter()
  const [severity, setSeverity] = useState<(typeof SEVERITIES)[number]['key']>(initial?.severity ?? 'problem')
  const [message, setMessage] = useState(initial?.message ?? '')
  const [tech, setTech] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  return (
    <Panel>
      <form
        className="space-y-4"
        onSubmit={e => {
          e.preventDefault()
          start(async () => {
            setError(null)
            let lastError = ''
            try {
              lastError = sessionStorage.getItem(LAST_ERROR_KEY) ?? ''
            } catch {}
            const details = tech ? { browser: navigator.userAgent.slice(0, 300), ...(lastError && { lastError }) } : null
            const r = await createTicket({ message, severity, page: from, tech: details })
            if (r.ok) router.push('/assistenza?inviata=1')
            else setError(r.error)
          })
        }}
      >
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Quanto è grave?</legend>
          {SEVERITIES.map(s => (
            <label key={s.key} className="flex items-center gap-2 text-sm">
              <input type="radio" name="severity" checked={severity === s.key} onChange={() => setSeverity(s.key)} className="accent-primary" />
              {s.label}
            </label>
          ))}
        </fieldset>
        <div className="space-y-1">
          <Label htmlFor="message">Cosa è successo?</Label>
          <Textarea
            id="message"
            rows={6}
            value={message}
            onChange={e => setMessage(e.target.value)}
            placeholder="Cosa stavi facendo, cosa ti aspettavi e cosa è successo invece"
          />
        </div>
        {from && <p className="text-sm text-muted-foreground">Scrivi dalla pagina {from}: la mandiamo con la segnalazione.</p>}
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={tech} onChange={e => setTech(e.target.checked)} className="mt-1 accent-primary" />
          Includi i dettagli tecnici (browser e ultimo errore della pagina): ci aiutano a capire il problema.
        </label>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          Invia
        </Button>
      </form>
    </Panel>
  )
}
