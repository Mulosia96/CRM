import Link from 'next/link'
import { CircleAlert } from 'lucide-react'
import { Panel } from '@/components/layout/panel'
import type { CampaignSummary } from '@/features/campaigns/send'
import { excludedLines, peopleText } from '@/features/campaigns/excluded'
import { STEP_LABEL, type StepKey } from '@/features/campaigns/steps'
import { AdviceToggle } from './advice-toggle'
import { SendPanel } from './send-panel'

/**
 * Step 5, "Controllo e invio": the mandatory summary in plain words (design §5.9), what is still missing with the
 * step to go back to, the email as it arrives, then Send or Schedule. Nothing leaves while something is missing.
 */
export function CheckStep({
  campaignId,
  summary,
  missing,
  hrefOf,
  html,
  subject,
  kindLabel,
  canEdit,
  canSend,
  planned,
  issueAt,
}: {
  campaignId: string
  summary: CampaignSummary
  missing: { step: StepKey; text: string }[]
  hrefOf: (s: StepKey) => string
  html: string
  subject: string
  kindLabel: string | null
  canEdit: boolean
  canSend: boolean
  planned: { local: string; label: string; outside: { from: number; to: number } | null } | null
  issueAt?: string
}) {
  const lines = excludedLines(summary)
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="space-y-4">
        {summary.suspended && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
            Gli invii promozionali sono sospesi per troppe segnalazioni di spam: la campagna non può partire.
          </p>
        )}
        {missing.length > 0 && (
          <Panel title="Prima di inviare manca">
            <ul className="space-y-2">
              {missing.map(m => (
                <li key={`${m.step}-${m.text}`} className="flex items-start gap-2 text-sm text-destructive">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    {m.text}.{' '}
                    <Link href={hrefOf(m.step)} className="font-medium underline">
                      Vai a {STEP_LABEL[m.step]}
                    </Link>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel title="A chi parte">
          <p className="text-2xl font-semibold tracking-tight">Parte a {peopleText(summary.recipients)}</p>
          {kindLabel && <p className="text-sm text-muted-foreground">{kindLabel}</p>}
          {lines.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              {lines.map(l => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
          {summary.todayLimit !== null && summary.recipients > summary.todayLimit && (
            <p className="mt-3 rounded-lg border border-warning/60 bg-warning/10 p-2 text-sm">
              Il tuo account è nuovo: oggi partono al massimo {summary.todayLimit.toLocaleString('it-IT')} email, le altre nei giorni seguenti.
            </p>
          )}
          {summary.monthMessage && (
            <p
              className={`mt-3 rounded-lg p-2 text-sm ${summary.monthLeft !== null && summary.recipients > summary.monthLeft ? 'border border-destructive/60 bg-destructive/10' : 'text-muted-foreground'}`}
            >
              {summary.monthMessage}
            </p>
          )}
          {summary.overAdvice > 0 && (
            <div className="mt-3 rounded-lg border border-warning/60 bg-warning/10 p-2 text-sm">
              <p>
                {peopleText(summary.overAdvice)} {summary.overAdvice === 1 ? 'ha' : 'hanno'} già ricevuto {summary.weeklyAdvice} o più email promozionali negli
                ultimi 7 giorni. Ti consigliamo di non scrivere più spesso, ma puoi mandarla lo stesso.
              </p>
              <AdviceToggle id={campaignId} skipping={false} canEdit={canEdit} />
            </div>
          )}
          {summary.skipOverAdvice && <AdviceToggle id={campaignId} skipping canEdit={canEdit} />}
        </Panel>
        {planned?.outside && (
          <p className="rounded-lg border border-warning/60 bg-warning/10 p-2 text-sm">
            Le email promozionali partono dalle {planned.outside.from} alle {planned.outside.to}: partirà all’apertura della fascia, alle {planned.outside.from}.
          </p>
        )}
        <SendPanel
          id={campaignId}
          token={summary.token}
          canSend={canSend && missing.length === 0 && !summary.suspended && summary.recipients > 0}
          hasPermission={canSend}
          planned={planned ? { local: planned.local, label: planned.label } : null}
          issueAt={issueAt}
        />
      </div>
      <Panel title={`L’email · ${subject || 'senza oggetto'}`} className="p-0 [&>div]:px-4 [&>div]:pt-4">
        <iframe title="Anteprima dell’email" srcDoc={html} sandbox="" className="h-[640px] w-full rounded-b-xl bg-white" />
      </Panel>
    </div>
  )
}
