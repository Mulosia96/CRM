'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { saveSendingRules } from '@/features/email/actions'
import type { SendingRules } from '@/features/email/settings'

const HOURS = Array.from({ length: 25 }, (_, h) => h)
const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm disabled:opacity-50'

/** The window of the promotional emails and the weekly advice (a suggestion in the summaries, never a block). */
export function SendingRulesForm({ initial, canEdit }: { initial: SendingRules; canEdit: boolean }) {
  const [rules, setRules] = useState(initial)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const set = (k: keyof SendingRules) => (e: { target: { value: string } }) => setRules(r => ({ ...r, [k]: Number(e.target.value) }))
  return (
    <form
      className="space-y-4 rounded-xl border bg-card p-4"
      onSubmit={e => {
        e.preventDefault()
        setMessage(null)
        startTransition(async () => {
          const r = await saveSendingRules(rules)
          setMessage(r.ok ? { ok: true, text: 'Regole salvate' } : { ok: false, text: r.error })
        })
      }}
    >
      <div>
        <h2 className="font-semibold">Quando partono le email promozionali</h2>
        <p className="text-sm text-muted-foreground">
          Campagne e automazioni partono solo in questa fascia (ora italiana). Le email di servizio, come le conferme, partono sempre subito.
        </p>
      </div>
      <fieldset disabled={!canEdit} className="grid min-w-0 gap-4 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="from-hour">Dalle ore</Label>
          <select id="from-hour" className={selectClass} value={rules.sendFromHour} onChange={set('sendFromHour')}>
            {HOURS.slice(0, 24).map(h => (
              <option key={h} value={h}>
                {String(h).padStart(2, '0')}:00
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="to-hour">Alle ore</Label>
          <select id="to-hour" className={selectClass} value={rules.sendToHour} onChange={set('sendToHour')}>
            {HOURS.slice(1).map(h => (
              <option key={h} value={h}>
                {String(h).padStart(2, '0')}:00
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="weekly-advice">Email consigliate a settimana</Label>
          <Input id="weekly-advice" type="number" min={1} max={14} value={rules.weeklyAdvice} onChange={set('weeklyAdvice')} />
        </div>
      </fieldset>
      <p className="text-sm text-muted-foreground">
        Il numero a settimana è un consiglio: nei riepiloghi ti diciamo chi ne ha già ricevute tante e puoi toglierlo dal pubblico, ma la scelta resta tua.
      </p>
      {canEdit && (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            Salva le regole
          </Button>
          {message && (
            <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'}>
              {message.text}
            </p>
          )}
        </div>
      )}
    </form>
  )
}
