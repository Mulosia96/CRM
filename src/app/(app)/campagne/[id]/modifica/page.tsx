import { eq } from 'drizzle-orm'
import { notFound, redirect } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { CheckStep } from '@/components/campaigns/steps/check-step'
import { ContentStep } from '@/components/campaigns/steps/content-step'
import { StepShell } from '@/components/campaigns/steps/step-shell'
import { WhatStep } from '@/components/campaigns/steps/what-step'
import { WhenStep } from '@/components/campaigns/steps/when-step'
import { WhoStep } from '@/components/campaigns/steps/who-step'
import { withUserDb } from '@/db/client'
import { accounts } from '@/db/schema'
import { assistantStateFor } from '@/features/ai/state'
import { CAMPAIGN_KIND_INFO } from '@/features/campaigns/kinds'
import { summaryFor } from '@/features/campaigns/send'
import { contentOf, getCampaign } from '@/features/campaigns/service'
import { missingBeforeSend, missingByStep, stepFromParam, stepNumber, stepsOf, type StepKey } from '@/features/campaigns/steps'
import { outsideWindow, spokenLocal } from '@/features/campaigns/when'
import { countAudienceFor, sendAdviceFor } from '@/features/campaigns/wizard'
import { brandFrom } from '@/features/email/brand'
import { renderEmail } from '@/features/email/render'
import { cleanBlocks } from '@/features/email/sanitize'
import { getEmailSettings } from '@/features/email/settings'
import { templateKindFor, templatesFor } from '@/features/email/templates'
import { listTemplates } from '@/features/email/templates-saved'
import { listEvents } from '@/features/events/service'
import { listMailingLists } from '@/features/mailing-lists/service'
import { can } from '@/features/members/permissions'
import { linkablePages } from '@/features/landing/service'
import { listSegments } from '@/features/segments/service'
import { getAppContext } from '@/lib/context'
import { formatDate, formatDateTime } from '@/lib/format'
import { guard } from '@/lib/guard'
import { utcToRomeLocal } from '@/lib/rome-time'
import { currentServiceCtx } from '@/lib/service-ctx'

export const metadata = { title: 'Campagna' }

const UUID = /^[0-9a-f-]{36}$/i
/** The earliest time the form offers, in Rome time. */
const inFiveMinutes = (now = new Date()) => utcToRomeLocal(new Date(now.getTime() + 5 * 60_000))

/** A draft in 5 steps (plan tappa 11, Task 2): ?passo=1..5, the bar on top, each step saved before moving. */
export default async function EditCampaignPage({ params, searchParams }: PageProps<'/campagne/[id]/modifica'>) {
  const { id } = await params
  const { passo } = await searchParams
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'campaigns')
  const sctx = await currentServiceCtx()
  const campaign = await withUserDb(ctx.userId, tx => getCampaign(tx, ctx.account.id, id))
  if (!campaign) notFound()
  // An approved issue of a newsletter can still be changed: saving takes the approval away.
  const issue = !!campaign.automationId
  const approvedIssue = issue && campaign.status === 'scheduled'
  if (campaign.status !== 'draft' && !approvedIssue) redirect(`/campagne/${id}`)

  const steps = stepsOf({ issue })
  const current = stepFromParam(passo, steps)
  const content = contentOf(campaign)
  const canEdit = can(ctx.role, 'campaigns', 'edit')
  const hasAudience = campaign.audience.lists.length + campaign.audience.segments.length > 0
  const count = !issue && hasAudience ? await countAudienceFor(sctx, campaign.audience) : null
  const facts = {
    name: campaign.name,
    kind: campaign.kind,
    eventId: campaign.eventId,
    audience: campaign.audience,
    contentChosen: campaign.contentChosen,
    subject: content.subject,
    plannedAt: campaign.plannedAt,
    issue,
    recipients: count?.ok ? count.data.recipients : null,
  }
  const missing = missingByStep(facts)
  const hrefOf = (s: StepKey) => `/campagne/${id}/modifica?passo=${stepNumber(s)}`

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: `/campagne`, label: 'Tutte le campagne' }}
        title={campaign.name}
        description={
          issue
            ? `Uscita della newsletter: parte ${campaign.scheduledAt ? `il ${formatDateTime(campaign.scheduledAt)}` : 'alla sua ora'} solo se qualcuno la approva nel controllo finale.`
            : 'Bozza: nessuno la riceve finché non la invii.'
        }
      />
      {approvedIssue && (
        <p role="status" className="rounded-lg border border-warning/60 bg-warning/10 p-3 text-sm">
          Questa uscita è approvata. Se la cambi, torna da approvare.
        </p>
      )}
      {campaign.sendError && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          La campagna programmata non è partita ed è tornata bozza: {campaign.sendError}. Controlla chi la riceve, poi riprogrammala dal controllo finale.
        </p>
      )}
      <StepShell campaignId={id} steps={steps} current={current} missing={missing} canEdit={canEdit}>
        {current === 'what' && <What ctx={ctx} campaign={campaign} canEdit={canEdit} />}
        {current === 'who' && <Who ctx={ctx} campaign={campaign} count={count?.ok ? count.data : null} canEdit={canEdit} />}
        {current === 'content' && <Content ctx={ctx} campaign={campaign} canEdit={canEdit} />}
        {current === 'when' && <When ctx={ctx} campaign={campaign} canEdit={canEdit} />}
        {current === 'check' && <Check ctx={ctx} campaign={campaign} facts={facts} hrefOf={hrefOf} canEdit={canEdit} />}
      </StepShell>
    </div>
  )
}

type Ctx = Awaited<ReturnType<typeof getAppContext>>
type Campaign = NonNullable<Awaited<ReturnType<typeof getCampaign>>>

async function What({ ctx, campaign, canEdit }: { ctx: Ctx; campaign: Campaign; canEdit: boolean }) {
  const { next, past } = await withUserDb(ctx.userId, tx => listEvents(tx, ctx.account.id))
  // The event of the draft stays in the choice even when it is over.
  const shown = [...next, ...past.filter(e => e.id === campaign.eventId)]
  return (
    <WhatStep
      campaignId={campaign.id}
      initial={{ name: campaign.name, kind: campaign.kind, eventId: campaign.eventId }}
      events={shown.map(e => ({ id: e.id, name: e.name, when: formatDate(e.startsOn) }))}
      canEdit={canEdit}
      canAutomate={can(ctx.role, 'automations', 'edit')}
    />
  )
}

async function Who({ ctx, campaign, count, canEdit }: { ctx: Ctx; campaign: Campaign; count: Parameters<typeof WhoStep>[0]['initialCount']; canEdit: boolean }) {
  const { lists, segments } = await withUserDb(ctx.userId, async tx => ({
    lists: await listMailingLists(tx, ctx.account.id),
    segments: await listSegments(tx, ctx.account.id, 'contact'),
  }))
  return (
    <WhoStep
      campaignId={campaign.id}
      initial={campaign.audience}
      initialCount={count}
      lists={lists.map(l => ({ id: l.id, name: l.name, detail: l.subscribed === 1 ? '1 iscritto' : `${l.subscribed} iscritti` }))}
      segments={segments.map(s => ({ id: s.id, name: s.name }))}
      canEdit={canEdit}
    />
  )
}

async function Content({ ctx, campaign, canEdit }: { ctx: Ctx; campaign: Campaign; canEdit: boolean }) {
  const { saved, account, pages } = await withUserDb(ctx.userId, async tx => ({
    saved: await listTemplates(tx, ctx.account.id),
    pages: can(ctx.role, 'sites', 'view') ? await linkablePages(tx, ctx.account.id) : [],
    account: (await tx.select({ businessType: accounts.businessType, sellsTo: accounts.sellsTo }).from(accounts).where(eq(accounts.id, ctx.account.id)))[0],
  }))
  const ready = templatesFor(account?.businessType ?? null, account?.sellsTo ?? null)
  const mine = templateKindFor(account?.businessType ?? null, account?.sellsTo ?? null)
  const occasion = CAMPAIGN_KIND_INFO[campaign.kind].occasion
  const assistant = await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })
  const content = contentOf(campaign)
  return (
    <ContentStep
      campaignId={campaign.id}
      chosen={campaign.contentChosen}
      initial={{ ...content, blocks: cleanBlocks(content.blocks) }}
      templates={{
        saved: saved.map(t => ({ id: t.id, name: t.name, subject: t.content.subject })),
        ready: ready.map(t => ({ key: t.key, name: t.name, subject: t.content.subject, mine: t.kind === mine, first: t.occasion === occasion })),
      }}
      canEdit={canEdit}
      ai={assistant.show}
      pages={pages}
    />
  )
}

async function When({ ctx, campaign, canEdit }: { ctx: Ctx; campaign: Campaign; canEdit: boolean }) {
  const advice = await withUserDb(ctx.userId, tx => sendAdviceFor(tx, ctx.account.id))
  return (
    <WhenStep
      campaignId={campaign.id}
      initial={campaign.plannedAt ? utcToRomeLocal(campaign.plannedAt) : null}
      advice={{ local: advice.local, why: advice.why, fromClicks: advice.fromClicks }}
      window={advice.window}
      minLocal={inFiveMinutes()}
      canEdit={canEdit}
    />
  )
}

async function Check({
  ctx,
  campaign,
  facts,
  hrefOf,
  canEdit,
}: {
  ctx: Ctx
  campaign: Campaign
  facts: Parameters<typeof missingBeforeSend>[0]
  hrefOf: (s: StepKey) => string
  canEdit: boolean
}) {
  const s = await summaryFor(await currentServiceCtx(), campaign.id)
  if (!s.ok) throw new Error(s.error)
  const summary = s.data
  const style = await withUserDb(ctx.userId, tx => getEmailSettings(tx, ctx.account.id))
  const content = contentOf(campaign)
  const { html } = renderEmail(
    { ...content, blocks: cleanBlocks(content.blocks) },
    {
      brand: brandFrom({ ...style, logoUrl: style.logoUrl || null }, style.senderName),
      merge: { nome: 'Mario', punti: 120, livello: 'Fedele', premio: 'Caffè omaggio', attivita: style.senderName, sito: style.website || 'https://esempio.it' },
      promotional: true,
      unsubscribeUrl: 'https://esempio.it/disiscrizione',
    },
  )
  // The count of the summary is the one that counts here (it also leaves out who is over the weekly advice).
  const missing = missingBeforeSend({ ...facts, recipients: facts.issue ? null : summary.recipients })
  // An issue of a newsletter is approved with the permission of the automations.
  const sendArea = campaign.automationId ? 'automations' : 'campaigns'
  const plannedLocal = campaign.plannedAt ? utcToRomeLocal(campaign.plannedAt) : null
  return (
    <CheckStep
      campaignId={campaign.id}
      summary={summary}
      missing={missing}
      hrefOf={hrefOf}
      html={html}
      subject={content.subject}
      kindLabel={campaign.automationId ? null : CAMPAIGN_KIND_INFO[campaign.kind].label}
      canEdit={canEdit}
      canSend={can(ctx.role, sendArea, 'send')}
      planned={
        plannedLocal && !campaign.automationId
          ? { local: plannedLocal, label: spokenLocal(plannedLocal), outside: outsideWindow(plannedLocal, summary.window) ? summary.window : null }
          : null
      }
      issueAt={campaign.automationId && campaign.scheduledAt ? `il ${formatDateTime(campaign.scheduledAt)}` : undefined}
    />
  )
}
