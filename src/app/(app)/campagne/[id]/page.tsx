import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { campaignStatusLabel, isWaiting } from '@/components/campaigns/campaign-status'
import { StatCard } from '@/components/dashboard/stat-card'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { SeeNumbers } from '@/components/reports/see-numbers'
import { Panel } from '@/components/layout/panel'
import { withUserDb } from '@/db/client'
import { LinkedTo } from '@/components/links/linked-to'
import { linksOf } from '@/features/links/service'
import { campaignReport, peopleByOutcome, type Outcome } from '@/features/campaigns/report'
import { getCampaign } from '@/features/campaigns/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { formatEuro } from '@/lib/money'
import { cn } from '@/lib/utils'
import { CancelScheduled } from './cancel-scheduled'
import { IssueActions } from './issue-actions'
import { SegmentFromOutcome } from './segment-from-outcome'

export const metadata = { title: 'Campagna' }

const UUID = /^[0-9a-f-]{36}$/i
const NUMBER = (n: number) => n.toLocaleString('it-IT')
const PERCENT = new Intl.NumberFormat('it-IT', { style: 'percent', maximumFractionDigits: 1 })

/** The outcomes you can open to see the people behind them, in the order of the page (clicks first: they are reliable). */
const OUTCOMES: { key: Outcome; label: string }[] = [
  { key: 'clicked', label: 'Hanno cliccato' },
  { key: 'opened', label: 'Hanno aperto' },
  { key: 'bounced', label: 'Rimbalzate' },
  { key: 'unsubscribed', label: 'Disiscritti' },
  { key: 'complained', label: 'Segnalata come spam' },
  { key: 'skipped', label: 'Non partite' },
]

/** A campaign that left or is about to: its state, then what happened (design §5.9). */
export default async function CampaignPage({ params, searchParams }: PageProps<'/campagne/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'campaigns')
  const asked = (await searchParams).esito
  const outcome = OUTCOMES.find(o => o.key === asked) ?? OUTCOMES[0]
  const data = await withUserDb(ctx.userId, async tx => {
    const campaign = await getCampaign(tx, ctx.account.id, id)
    if (!campaign || campaign.status === 'draft') return { campaign }
    return {
      campaign,
      report: await campaignReport(tx, ctx.account.id, id, ctx.role),
      people: await peopleByOutcome(tx, ctx.account.id, id, outcome.key),
      links: await linksOf(tx, { accountId: ctx.account.id, role: ctx.role, modules: ctx.account.modules }, 'campaign', id),
    }
  })
  const { campaign } = data
  if (!campaign) notFound()
  if (campaign.status === 'draft') redirect(`/campagne/${id}/modifica`)
  const { report, people, links } = data as Required<typeof data>
  const due = isWaiting(campaign)
  const delivered = report.delivered > 0 ? report.delivered : report.sent
  const share = (n: number) => (delivered > 0 ? PERCENT.format(n / delivered) : '–')

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/campagne', label: 'Tutte le campagne' }}
        title={campaign.name}
        description={campaign.subject}
        actions={
          due ? (
            campaign.automationId ? (
              <IssueActions id={campaign.id} canApprove={can(ctx.role, 'automations', 'send')} canEdit={can(ctx.role, 'campaigns', 'edit')} />
            ) : (
              can(ctx.role, 'campaigns', 'send') && <CancelScheduled id={campaign.id} />
            )
          ) : (
            !campaign.automationId && can(ctx.role, 'reports', 'view') && <SeeNumbers template="email" param="campagna" value={campaign.name} />
          )
        }
      />
      {campaign.automationId && (
        <p className="text-sm text-muted-foreground">
          Uscita della newsletter{campaign.status === 'scheduled' ? ', approvata: parte alla sua ora.' : '.'}
          {campaign.status === 'skipped' && campaign.sendError ? ` ${campaign.sendError}.` : ''}
        </p>
      )}
      <p role="status" className="text-lg font-medium">
        {campaignStatusLabel(campaign)}
        {report.queued > 0 && <span className="ml-2 text-base font-normal text-muted-foreground">({NUMBER(report.queued)} ancora in coda)</span>}
      </p>

      {report.sent > 0 && (
        <>
          <section aria-label="Risultati della campagna" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Clic" value={`${NUMBER(report.clicked)} · ${share(report.clicked)}`} />
            <StatCard label="Aperture" value={`${NUMBER(report.opened)} · ${share(report.opened)}`} />
            <StatCard label={report.delivered > 0 ? 'Consegnate' : 'Inviate'} value={NUMBER(delivered)} />
            {report.sales ? (
              <StatCard label="Vendite generate" value={`${formatEuro(report.sales.totalCents)} · ${NUMBER(report.sales.orders)} ordini`} />
            ) : (
              <StatCard label="Disiscritti" value={NUMBER(report.unsubscribed)} />
            )}
          </section>
          <p className="text-sm text-muted-foreground">
            Le aperture sono indicative: molti programmi di posta le nascondono o le contano da soli. I clic sono il dato affidabile.
            {report.sales && ' Le vendite contano gli ordini fatti entro 7 giorni dal clic, ognuno solo per l’ultima campagna cliccata.'}
          </p>
          <p className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span>
              Rimbalzate: <b className="tabular-nums">{NUMBER(report.bounced)}</b>
            </span>
            {report.sales && (
              <span>
                Disiscritti: <b className="tabular-nums">{NUMBER(report.unsubscribed)}</b>
              </span>
            )}
            <span>
              Segnalata come spam: <b className="tabular-nums">{NUMBER(report.complained)}</b>
            </span>
            {report.skipped + report.failed + report.interrupted > 0 && (
              <span>
                Non partite: <b className="tabular-nums">{NUMBER(report.skipped + report.failed + report.interrupted)}</b>
              </span>
            )}
          </p>
        </>
      )}

      {report.sent + report.skipped > 0 && (
        <Panel
          title="Chi ha fatto cosa"
          actions={
            can(ctx.role, 'campaigns', 'export') && (
              <a href={`/campagne/${id}/destinatari`} download className="text-sm font-medium underline">
                Scarica i destinatari
              </a>
            )
          }
        >
          <nav aria-label="Esito" className="mb-3 flex flex-wrap gap-2">
            {OUTCOMES.map(o => (
              <Link
                key={o.key}
                href={`/campagne/${id}?esito=${o.key}`}
                aria-current={o.key === outcome.key ? 'page' : undefined}
                className={cn('rounded-full border px-3 py-1 text-sm', o.key === outcome.key && 'border-primary bg-primary text-primary-foreground')}
              >
                {o.label}
              </Link>
            ))}
          </nav>
          {people.length === 0 ? (
            <EmptyState title="Nessuno qui." text="Quando qualcuno lo fa, lo trovi in questo elenco." />
          ) : (
            <div className="space-y-3">
              <ul aria-label={outcome.label} className="divide-y border-y">
                {people.map(p => (
                  <li key={p.contactId} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                    <Link href={`/contatti/${p.contactId}`} className="min-w-0 flex-1 font-medium hover:underline">
                      {p.name}
                    </Link>
                    <span className="text-muted-foreground">{p.email}</span>
                  </li>
                ))}
              </ul>
              {people.length === 100 && (
                <p className="text-sm text-muted-foreground">Mostrate le prime 100 persone: il segmento e il file le comprendono tutte.</p>
              )}
              {can(ctx.role, 'segments', 'edit') && (
                <SegmentFromOutcome key={outcome.key} id={id} outcome={outcome.key} defaultName={`${campaign.name}: ${outcome.label.toLowerCase()}`} />
              )}
            </div>
          )}
        </Panel>
      )}
      <LinkedTo groups={links} empty={null} />
    </div>
  )
}
