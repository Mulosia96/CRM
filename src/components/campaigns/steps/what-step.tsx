'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import { ArrowRight } from 'lucide-react'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { CampaignKind } from '@/db/schema'
import { saveCampaignDraft, startCampaign } from '@/features/campaigns/actions'
import { CAMPAIGN_KIND_INFO, CAMPAIGN_KINDS, suggestedName } from '@/features/campaigns/kinds'
import { cn } from '@/lib/utils'
import { useStepSave } from './step-shell'

const AUTOMATIONS_HREF = '/automazioni/nuova'

/** Step 1, "Cosa": the name and the kind of campaign, with an example for each; the event for an invitation. */
export function WhatStep({
  campaignId,
  initial,
  events,
  canEdit,
  canAutomate,
}: {
  /** Null on /campagne/nuova: the draft is made by "Avanti". */
  campaignId: string | null
  initial: { name: string; kind: CampaignKind; eventId: string | null }
  events: { id: string; name: string; when: string }[]
  canEdit: boolean
  canAutomate: boolean
}) {
  const id = useId()
  const router = useRouter()
  const [kind, setKind] = useState(initial.kind)
  const [eventId, setEventId] = useState(initial.eventId ?? '')
  const eventName = events.find(e => e.id === eventId)?.name
  // The name follows the kind until the person writes their own.
  const [name, setName] = useState(initial.name)
  const [touched, setTouched] = useState(campaignId !== null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const shownName = touched ? name : suggestedName(kind, new Date(), eventName)
  useStepSave(() => saveCampaignDraft(campaignId!, { name: shownName, kind, eventId: kind === 'event' ? eventId || null : null }))

  return (
    <div className="space-y-4">
      <Panel title="Che campagna è?">
        <fieldset disabled={!canEdit} className="space-y-3">
          <legend className="sr-only">Tipo di campagna</legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {CAMPAIGN_KINDS.map(k => (
              <label
                key={k}
                className={cn(
                  'flex cursor-pointer flex-col gap-1 rounded-xl border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                  kind === k && 'border-primary bg-muted',
                )}
              >
                <span className="flex items-center gap-2 font-medium">
                  <input type="radio" name={`${id}-kind`} value={k} checked={kind === k} onChange={() => setKind(k)} className="accent-primary" />
                  {CAMPAIGN_KIND_INFO[k].label}
                </span>
                <span className="text-sm text-muted-foreground">{CAMPAIGN_KIND_INFO[k].example}</span>
              </label>
            ))}
          </div>
          {kind === 'newsletter' && canAutomate && (
            <p className="text-sm">
              Vuoi che esca da sola ogni settimana o ogni mese?{' '}
              <Link href={AUTOMATIONS_HREF} className="underline">
                Crea una newsletter automatica
              </Link>
              .
            </p>
          )}
          {kind === 'event' && (
            <div className="max-w-md space-y-1">
              <Label htmlFor={`${id}-event`}>Evento</Label>
              {events.length === 0 ? (
                <p className="text-sm text-muted-foreground">Non hai eventi in arrivo: creane uno in Eventi, poi torna qui.</p>
              ) : (
                <select id={`${id}-event`} className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm" value={eventId} onChange={e => setEventId(e.target.value)}>
                  <option value="">Scegli l’evento…</option>
                  {events.map(e => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.when})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
          <div className="max-w-md space-y-1">
            <Label htmlFor={`${id}-name`}>Nome della campagna (lo vedi solo tu)</Label>
            <Input
              id={`${id}-name`}
              value={shownName}
              onChange={e => {
                setTouched(true)
                setName(e.target.value)
              }}
            />
          </div>
        </fieldset>
      </Panel>
      {campaignId === null && canEdit && (
        <>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end border-t pt-4">
            <Button
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  setError(null)
                  if (kind === 'event' && !eventId) return setError('Scegli l’evento a cui inviti')
                  const r = await startCampaign({ name: shownName, kind, eventId: kind === 'event' ? eventId : null })
                  if (!r.ok) return setError(r.error)
                  router.push(`/campagne/${r.data.id}/modifica?passo=2`)
                })
              }
            >
              Avanti: A chi
              <ArrowRight aria-hidden />
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
