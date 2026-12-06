import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { ContractsBox } from '@/components/contracts/contracts-box'
import { DealStageControl, DeleteDealButton } from '@/components/sales/deal-stage-control'
import { QuotesBox } from '@/components/sales/quotes-box'
import { RecordReminders } from '@/components/sales/record-reminders'
import { RecordTasks } from '@/components/tasks/record-tasks'
import { Timeline } from '@/components/timeline/timeline'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { contractsOf } from '@/features/contracts/service'
import { listMembers } from '@/features/members/service'
import { can } from '@/features/members/permissions'
import { getDeal, LOST_REASONS } from '@/features/sales/deals'
import { listPipelines } from '@/features/sales/pipelines'
import { listQuotes } from '@/features/sales/quotes'
import { hiddenKinds, listTimeline } from '@/features/timeline/service'
import { getAppContext } from '@/lib/context'
import { formatDateTime } from '@/lib/format'
import { guard } from '@/lib/guard'
import { formatEuro } from '@/lib/money'

export const metadata = { title: 'Trattativa' }

const UUID = /^[0-9a-f-]{36}$/i

export default async function DealPage({ params }: PageProps<'/trattative/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'sales')
  const data = await withUserDb(ctx.userId, async tx => {
    const deal = await getDeal(tx, ctx.account.id, id)
    if (!deal) return null
    return {
      deal,
      pipeline: (await listPipelines(tx, ctx.account.id)).find(p => p.id === deal.pipelineId),
      timeline: await listTimeline(tx, ctx.account.id, 'deal', id, undefined, hiddenKinds(ctx.role)),
      quotes: await listQuotes(tx, ctx.account.id, { dealId: id }),
      contracts: ctx.account.modules.contracts ? await contractsOf(tx, ctx.account.id, { dealId: id }) : null,
    }
  })
  if (!data) notFound()
  const { deal, pipeline, timeline, quotes, contracts } = data
  const owner = deal.ownerUserId
    ? (await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })).find(m => m.userId === deal.ownerUserId)
    : null
  const canEdit = can(ctx.role, 'sales', 'edit')
  const canSeeContacts = can(ctx.role, 'contacts', 'view')

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/trattative', label: 'Trattative' }}
        title={deal.title}
        description={pipeline && pipeline.name}
        actions={
          <>
            {canEdit && contracts && deal.stageKind === 'won' && (
              <Button size="sm" nativeButton={false} render={<Link href={`/contratti/nuovo?trattativa=${deal.id}`} />}>
                Crea contratto
              </Button>
            )}
            {canEdit && (
              <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/trattative/${deal.id}/modifica`} />}>
                Modifica
              </Button>
            )}
            {can(ctx.role, 'sales', 'delete') && <DeleteDealButton dealId={deal.id} title={deal.title} />}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <div className="space-y-4">
          <Panel title="La trattativa">
            <dl className="space-y-3 text-sm">
              {canEdit && pipeline ? (
                <DealStageControl dealId={deal.id} title={deal.title} stageId={deal.stageId} stages={pipeline.stages} lostReasons={LOST_REASONS} />
              ) : (
                <div>
                  <dt className="text-muted-foreground">Fase</dt>
                  <dd>{deal.stageName}</dd>
                </div>
              )}
              {deal.stageKind === 'lost' && deal.lostReason && (
                <div>
                  <dt className="text-muted-foreground">Motivo</dt>
                  <dd>{deal.lostReason}</dd>
                </div>
              )}
              <div>
                <dt className="text-muted-foreground">Valore (IVA esclusa)</dt>
                <dd className="text-lg font-semibold tabular-nums">{formatEuro(deal.valueCents)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Chiusura prevista</dt>
                <dd>
                  {deal.expectedCloseOn ? new Date(`${deal.expectedCloseOn}T12:00:00`).toLocaleDateString('it-IT', { dateStyle: 'long' }) : 'Non indicata'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Responsabile</dt>
                <dd>{owner?.email ?? 'Nessuno'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Cliente</dt>
                <dd className="space-y-1">
                  {!deal.contactId && !deal.companyId && 'Non indicato'}
                  {deal.contactId &&
                    (canSeeContacts ? (
                      <Link href={`/contatti/${deal.contactId}`} className="block underline">
                        {deal.contactName ?? deal.customer}
                      </Link>
                    ) : (
                      <span className="block">{deal.contactName ?? deal.customer}</span>
                    ))}
                  {deal.companyId &&
                    (canSeeContacts ? (
                      <Link href={`/aziende/${deal.companyId}`} className="block underline">
                        {deal.companyName}
                      </Link>
                    ) : (
                      <span className="block">{deal.companyName}</span>
                    ))}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Nella fase dal</dt>
                <dd>{formatDateTime(deal.stageChangedAt)}</dd>
              </div>
            </dl>
          </Panel>
          <QuotesBox quotes={quotes} newLink={canEdit ? { dealId: deal.id } : undefined} />
          {contracts && contracts.length > 0 && <ContractsBox contracts={contracts} />}
          <RecordReminders ctx={ctx} link={{ dealId: deal.id }} />
          <RecordTasks ctx={ctx} link={{ dealId: deal.id }} />
        </div>
        <Panel title="Cronologia">
          <Timeline
            entityType="deal"
            entityId={deal.id}
            initial={timeline.items.map(i => ({ ...i, occurredAt: i.occurredAt.toISOString() }))}
            initialCursor={timeline.nextCursor}
            currentUserId={ctx.userId}
            isOwner={ctx.role.owner}
            canWrite={canEdit}
          />
        </Panel>
      </div>
    </div>
  )
}
