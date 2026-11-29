import { notFound, redirect } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { withUserDb } from '@/db/client'
import { summaryFor } from '@/features/campaigns/send'
import { contentOf, getCampaign } from '@/features/campaigns/service'
import { brandFrom } from '@/features/email/brand'
import { renderEmail } from '@/features/email/render'
import { cleanBlocks } from '@/features/email/sanitize'
import { getEmailSettings } from '@/features/email/settings'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { formatDateTime } from '@/lib/format'
import { utcToRomeLocal } from '@/lib/rome-time'
import { currentServiceCtx } from '@/lib/service-ctx'
import { AdviceToggle } from './advice-toggle'
import { SendPanel } from './send-panel'

export const metadata = { title: 'Riepilogo' }

const UUID = /^[0-9a-f-]{36}$/i
/** The earliest time the form offers, in Rome time. */
const inFiveMinutes = (now = new Date()) => utcToRomeLocal(new Date(now.getTime() + 5 * 60_000))
const people = (n: number) => (n === 1 ? '1 persona' : `${n.toLocaleString('it-IT')} persone`)
const REASONS: [keyof Excluded, string][] = [
  ['noConsent', 'senza consenso alle email'],
  ['unsubscribed', 'si è disiscritta dalla lista'],
  ['noEmail', 'senza indirizzo email'],
  ['blocked', 'indirizzo bloccato perché un’email è rimbalzata'],
  ['inTrash', 'nel cestino'],
  ['excludedByRule', 'tra le persone escluse'],
  ['sameEmail', 'stessa email di un’altra persona'],
  ['overAdvice', 'tolte perché hanno già ricevuto molte email questa settimana'],
]
type Excluded = Record<'noConsent' | 'unsubscribed' | 'noEmail' | 'blocked' | 'inTrash' | 'excludedByRule' | 'sameEmail' | 'overAdvice', number>

/** The mandatory summary before sending (design §5.9): to how many, who is left out and why, the email, when. */
export default async function SummaryPage({ params }: PageProps<'/campagne/[id]/riepilogo'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'campaigns')
  const data = await withUserDb(ctx.userId, async tx => {
    const campaign = await getCampaign(tx, ctx.account.id, id)
    return campaign ? { campaign, style: await getEmailSettings(tx, ctx.account.id) } : null
  })
  if (!data) notFound()
  if (data.campaign.status !== 'draft') redirect(`/campagne/${id}`)
  const s = await summaryFor(await currentServiceCtx(), id)
  if (!s.ok) throw new Error(s.error)
  const summary = s.data
  const content = contentOf(data.campaign)
  const { html } = renderEmail(
    { ...content, blocks: cleanBlocks(content.blocks) },
    {
      brand: brandFrom({ ...data.style, logoUrl: data.style.logoUrl || null }, data.style.senderName),
      merge: {
        nome: 'Mario',
        punti: 120,
        livello: 'Fedele',
        premio: 'Caffè omaggio',
        attivita: data.style.senderName,
        sito: data.style.website || 'https://esempio.it',
      },
      promotional: true,
      unsubscribeUrl: 'https://esempio.it/disiscrizione',
    },
  )
  // An issue of a newsletter is approved with the permission of the automations.
  const sendArea = data.campaign.automationId ? 'automations' : 'campaigns'
  const excludedLines = REASONS.filter(([k]) => summary[k] > 0).map(([k, label]) => `${summary[k]} ${summary[k] === 1 ? 'esclusa' : 'escluse'}: ${label}`)

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: `/campagne/${id}/modifica`, label: 'Torna alla bozza' }}
        title="Riepilogo"
        description={`${data.campaign.name} · ${content.subject}`}
      />
      {summary.suspended && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          Gli invii promozionali sono sospesi per troppe segnalazioni di spam: la campagna non può partire.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-4">
          <Panel title="A chi parte">
            <p className="text-2xl font-semibold tracking-tight">Parte a {people(summary.recipients)}</p>
            {excludedLines.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                {excludedLines.map(l => (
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
                  {people(summary.overAdvice)} {summary.overAdvice === 1 ? 'ha' : 'hanno'} già ricevuto {summary.weeklyAdvice} o più email promozionali negli
                  ultimi 7 giorni. Ti consigliamo di non scrivere più spesso, ma puoi mandarla lo stesso.
                </p>
                <AdviceToggle id={id} skipping={false} canEdit={can(ctx.role, 'campaigns', 'edit')} />
              </div>
            )}
            {summary.skipOverAdvice && <AdviceToggle id={id} skipping canEdit={can(ctx.role, 'campaigns', 'edit')} />}
          </Panel>
          <SendPanel
            id={id}
            token={summary.token}
            canSend={can(ctx.role, sendArea, 'send') && !summary.suspended && summary.recipients > 0}
            hasPermission={can(ctx.role, sendArea, 'send')}
            issueAt={data.campaign.automationId && data.campaign.scheduledAt ? `il ${formatDateTime(data.campaign.scheduledAt)}` : undefined}
            minLocal={inFiveMinutes()}
            window={summary.window}
          />
        </div>
        <Panel title="L’email" className="p-0 [&>div]:px-4 [&>div]:pt-4">
          <iframe title="Anteprima dell’email" srcDoc={html} sandbox="" className="h-[640px] w-full rounded-b-xl bg-white" />
        </Panel>
      </div>
    </div>
  )
}
