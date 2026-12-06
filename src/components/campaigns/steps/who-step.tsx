'use client'

import { useEffect, useRef, useState } from 'react'
import { AudiencePicker } from '@/components/campaigns/audience-picker'
import { Panel } from '@/components/layout/panel'
import type { Audience } from '@/db/schema'
import { countAudience, saveCampaignDraft } from '@/features/campaigns/actions'
import { excludedLines, peopleText, type Excluded } from '@/features/campaigns/excluded'
import { useStepSave } from './step-shell'

/** Step 2, "A chi": lists and segments, with how many receive it now and who is left out and why. */
export function WhoStep({
  campaignId,
  initial,
  initialCount,
  lists,
  segments,
  canEdit,
}: {
  campaignId: string
  initial: Audience
  initialCount: { recipients: number; excluded: Excluded } | null
  lists: { id: string; name: string; detail?: string }[]
  segments: { id: string; name: string }[]
  canEdit: boolean
}) {
  const [audience, setAudience] = useState(initial)
  const [count, setCount] = useState(initialCount)
  const [counting, setCounting] = useState(false)
  const first = useRef(true)
  useStepSave(() => saveCampaignDraft(campaignId, { audience }))

  // The count follows the choice, half a second after the last click.
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setCounting(true)
    const t = setTimeout(async () => {
      const r = await countAudience(audience)
      if (r.ok) setCount(r.data)
      setCounting(false)
    }, 500)
    return () => clearTimeout(t)
  }, [audience])

  const none = audience.lists.length + audience.segments.length === 0
  const lines = count ? excludedLines(count.excluded) : []
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <AudiencePicker value={audience} onChange={setAudience} lists={lists} segments={segments} disabled={!canEdit} />
      <Panel title="La riceveranno" aria-busy={counting}>
        {none ? (
          <p className="text-sm text-muted-foreground">Scegli almeno una lista o un segmento.</p>
        ) : count ? (
          <div role="status" className="space-y-2">
            <p className="text-2xl font-semibold tracking-tight">{peopleText(count.recipients)}</p>
            <p className="text-sm text-muted-foreground">Solo chi ha dato il consenso alle email promozionali, una volta sola anche se è in più liste.</p>
            {lines.length > 0 && (
              <ul className="space-y-1 border-t pt-2 text-sm text-muted-foreground">
                {lines.map(l => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Sto contando…</p>
        )}
      </Panel>
    </div>
  )
}
