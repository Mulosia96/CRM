import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ContractActions, ContractFiles } from '@/components/contracts/contract-controls'
import { ContractStateBadge } from '@/components/contracts/state-badge'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import type { ContractEventKind } from '@/db/schema'
import { FREQUENCY_LABEL, longDay, renewedDates } from '@/features/contracts/dates'
import { getContract, MAX_FILES } from '@/features/contracts/service'
import { can } from '@/features/members/permissions'
import { listMembers } from '@/features/members/service'
import { getAppContext } from '@/lib/context'
import { formatDate, formatDateTime } from '@/lib/format'
import { guard } from '@/lib/guard'
import { formatEuro } from '@/lib/money'
import { romeDay } from '@/lib/rome-time'

export const metadata = { title: 'Contratto' }

const EVENT_LABEL: Record<ContractEventKind, string> = {
  created: 'Creato',
  activated: 'Reso attivo',
  renewed: 'Rinnovato',
  cancelled: 'Disdetto',
  expired: 'Scaduto',
  alert_end: 'Avviso: sta per finire',
  alert_notice: 'Avviso: ultimi giorni per la disdetta',
  alert_renew: 'Avviso: registra il rinnovo',
  reopened: 'Di nuovo attivo',
}

function eventDetail(kind: ContractEventKind, data: Record<string, unknown>): string | null {
  const d = (k: string) => (typeof data[k] === 'string' ? longDay(data[k] as string) : null)
  if (kind === 'renewed' && d('endsOn')) return `fino al ${d('endsOn')}`
  if (kind === 'cancelled') return [d('on') && `il ${d('on')}`, typeof data.reason === 'string' && data.reason].filter(Boolean).join(': ') || null
  if (kind === 'reopened' && d('endsOn')) return `fino al ${d('endsOn')}`
  return null
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

export default async function ContractPage({ params }: PageProps<'/contratti/[id]'>) {
  const { id } = await params
  const ctx = await getAppContext()
  if (!ctx.account.modules.contracts) notFound()
  guard(ctx, 'sales')
  const c = await withUserDb(ctx.userId, tx => getContract(tx, ctx.account.id, id))
  if (!c) notFound()
  const owner = c.ownerUserId
    ? (await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })).find(m => m.userId === c.ownerUserId)
    : null
  const canEdit = can(ctx.role, 'sales', 'edit')
  const canSeeContacts = can(ctx.role, 'contacts', 'view')
  const next = renewedDates(c)
  const today = romeDay(new Date())

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/contratti', label: 'Contratti' }}
        title={c.title}
        description={c.kind}
        actions={
          canEdit && (
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/contratti/${c.id}/modifica`} />}>
              Modifica
            </Button>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <ContractStateBadge state={c.state} />
        {c.state === 'to_renew' && <span className="text-sm">È finito e si rinnova da solo: registra il rinnovo con il pulsante qui sotto.</span>}
        {c.state === 'expiring' && c.endsOn && <span className="text-sm">Finisce il {longDay(c.endsOn)}.</span>}
      </div>
      <ContractActions
        id={c.id}
        title={c.title}
        status={c.status}
        renewTo={next ? formatDate(next.endsOn) : null}
        today={today}
        canEdit={canEdit}
        canDelete={can(ctx.role, 'sales', 'delete')}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Il contratto">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Row label="Cliente">
              {!c.contactId && !c.companyId && 'Non indicato'}
              {c.companyId &&
                (canSeeContacts ? (
                  <Link href={`/aziende/${c.companyId}`} className="block underline">
                    Azienda: {c.customer}
                  </Link>
                ) : (
                  <span className="block">{c.customer}</span>
                ))}
              {c.contactId &&
                (canSeeContacts ? (
                  <Link href={`/contatti/${c.contactId}`} className="block underline">
                    {c.companyId ? 'La persona' : c.customer}
                  </Link>
                ) : (
                  !c.companyId && <span className="block">{c.customer}</span>
                ))}
            </Row>
            <Row label="Responsabile">{owner?.email ?? 'Nessuno'}</Row>
            <Row label="Valore (IVA esclusa)">
              <span className="text-lg font-semibold tabular-nums">{formatEuro(c.valueCents)}</span> {FREQUENCY_LABEL[c.frequency]}
            </Row>
            <Row label="All’anno">{c.annualCents === null ? '—' : formatEuro(c.annualCents)}</Row>
            <Row label="Per tutta la durata">{c.totalCents === null ? 'Senza scadenza' : formatEuro(c.totalCents)}</Row>
            <Row label="Rinnovato">{c.renewals === 0 ? 'Mai' : c.renewals === 1 ? '1 volta' : `${c.renewals} volte`}</Row>
            {c.deal && (
              <Row label="Dalla trattativa">
                <Link href={`/trattative/${c.deal.id}`} className="underline">
                  {c.deal.title}
                </Link>
              </Row>
            )}
            {c.quote && (
              <Row label="Preventivo">
                <Link href={`/trattative/preventivi/${c.quote.id}`} className="underline">
                  N. {c.quote.number}
                </Link>
              </Row>
            )}
          </dl>
          {c.notes && <p className="mt-3 text-sm whitespace-pre-line">{c.notes}</p>}
        </Panel>
        <Panel title="Date e avvisi">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Row label="Firmato il">{c.signedOn ? longDay(c.signedOn) : 'Non indicato'}</Row>
            <Row label="Inizia il">{longDay(c.startsOn)}</Row>
            <Row label="Finisce il">{c.endsOn ? longDay(c.endsOn) : 'Senza scadenza'}</Row>
            <Row label="Rinnovo tacito">
              {c.tacitRenewal ? `Sì, ${c.renewalMonths ? `di ${c.renewalMonths} mesi` : 'della stessa durata'}, con ${c.noticeDays} giorni di preavviso` : 'No'}
            </Row>
            {c.tacitRenewal && c.noticeDeadline && <Row label="Ultimo giorno per la disdetta">{longDay(c.noticeDeadline)}</Row>}
            <Row label="Avvisi">
              {c.alertDays.length ? `${c.alertDays.join(' e ')} giorni prima della fine` : 'Nessuno prima della fine'}
              {c.tacitRenewal && c.noticeAlertDays ? `; ${c.noticeAlertDays} giorni prima dell’ultimo giorno per la disdetta` : ''}
            </Row>
            {c.status === 'cancelled' && (
              <Row label="Disdetto">
                {c.cancelledOn ? `il ${longDay(c.cancelledOn)}` : 'Sì'}
                {c.cancelReason && `: ${c.cancelReason}`}
              </Row>
            )}
          </dl>
        </Panel>
        <Panel title="File">
          <ContractFiles contractId={c.id} files={c.files} canEdit={canEdit} max={MAX_FILES} />
        </Panel>
        <Panel title="Storia">
          <ol className="space-y-2 text-sm">
            {c.events.length === 0 && <li className="text-muted-foreground">Ancora niente.</li>}
            {c.events.map(e => (
              <li key={e.id} className="flex justify-between gap-2">
                <span>
                  {EVENT_LABEL[e.kind]}
                  {eventDetail(e.kind, e.data) && <span className="text-muted-foreground"> {eventDetail(e.kind, e.data)}</span>}
                </span>
                <span className="shrink-0 text-muted-foreground">{formatDateTime(e.createdAt)}</span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </div>
  )
}
