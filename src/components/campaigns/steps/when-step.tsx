'use client'

import { useId, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { saveCampaignDraft } from '@/features/campaigns/actions'
import { outsideWindow, spokenLocal } from '@/features/campaigns/when'
import { useStepSave } from './step-shell'

/** Step 4, "Quando": as soon as it is sent, or a day and time (Rome), with the advised time of this business. */
export function WhenStep({
  campaignId,
  initial,
  advice,
  window,
  minLocal,
  canEdit,
}: {
  campaignId: string
  /** Rome time, or null for "as soon as it is sent". */
  initial: string | null
  advice: { local: string; why: string; fromClicks: boolean }
  window: { from: number; to: number }
  minLocal: string
  canEdit: boolean
}) {
  const id = useId()
  const [mode, setMode] = useState<'now' | 'at'>(initial ? 'at' : 'now')
  const [at, setAt] = useState(initial ?? '')
  useStepSave(async () => {
    if (mode === 'at' && !at) return { ok: false, error: 'Scegli il giorno e l’ora, oppure “Appena la invii”' }
    return saveCampaignDraft(campaignId, { plannedLocal: mode === 'now' ? null : at })
  })

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Panel title="Quando parte?">
        <fieldset disabled={!canEdit} className="space-y-3">
          <legend className="sr-only">Quando parte la campagna</legend>
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border p-3 has-[:checked]:border-primary has-[:checked]:bg-muted">
            <input type="radio" name={`${id}-when`} checked={mode === 'now'} onChange={() => setMode('now')} className="mt-1 accent-primary" />
            <span>
              <span className="block font-medium">Appena la invii</span>
              <span className="text-sm text-muted-foreground">Parte quando premi “Invia” nel controllo finale.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border p-3 has-[:checked]:border-primary has-[:checked]:bg-muted">
            <input type="radio" name={`${id}-when`} checked={mode === 'at'} onChange={() => setMode('at')} className="mt-1 accent-primary" />
            <span>
              <span className="block font-medium">Un giorno e un’ora</span>
              <span className="text-sm text-muted-foreground">La programmi nel controllo finale e parte da sola.</span>
            </span>
          </label>
          {mode === 'at' && (
            <div className="max-w-xs space-y-1">
              <Label htmlFor={`${id}-at`}>Giorno e ora (ora italiana)</Label>
              <Input id={`${id}-at`} type="datetime-local" min={minLocal} value={at} onChange={e => setAt(e.target.value)} />
            </div>
          )}
          {mode === 'at' && at && outsideWindow(at, window) && (
            <p className="rounded-lg border border-warning/60 bg-warning/10 p-2 text-sm">
              Le email promozionali partono dalle {window.from} alle {window.to}: a quest’ora partirà all’apertura della fascia, alle {window.from}.
            </p>
          )}
        </fieldset>
      </Panel>
      <Panel title="L’orario consigliato">
        <div className="space-y-3">
          <p className="flex items-start gap-2">
            <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span>
              <span className="block font-medium first-letter:uppercase">{spokenLocal(advice.local)}</span>
              <span className="text-sm text-muted-foreground">{advice.why}</span>
            </span>
          </p>
          {!advice.fromClicks && (
            <p className="text-sm text-muted-foreground">Quando i tuoi clienti avranno cliccato abbastanza, il consiglio si baserà su di loro.</p>
          )}
          {canEdit && (
            <Button
              variant="outline"
              disabled={mode === 'at' && at === advice.local}
              onClick={() => {
                setMode('at')
                setAt(advice.local)
              }}
            >
              Usa questo orario
            </Button>
          )}
        </div>
      </Panel>
    </div>
  )
}
