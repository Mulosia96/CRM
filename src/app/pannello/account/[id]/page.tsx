import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { accountDetail } from '@/features/admin/service'
import { formatDateTime } from '@/lib/format'
import { STATUS_LABEL, date, ofLimit, usd } from '../../labels'
import { AccountActions } from './account-actions'

export const metadata = { title: 'Account' }

/** One account: plan, usage, payment events, and what Simone can change. */
export default async function PanelAccountPage({ params }: PageProps<'/pannello/account/[id]'>) {
  const { id } = await params
  const a = await accountDetail(id)
  if (!a) notFound()
  const s = a.subscription
  return (
    <>
      <PageHeader
        back={{ href: '/pannello', label: 'Account' }}
        title={a.name}
        description={`Titolare: ${a.ownerEmail ?? '—'} · creato il ${date(a.createdAt)}`}
      />
      <Panel title="Piano">
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Piano</dt>
            <dd className="font-medium">
              {a.planKey === 'pro' ? 'Pro' : 'Base'}, {s.period === 'year' ? 'annuale' : 'mensile'}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Stato</dt>
            <dd className="font-medium">
              {STATUS_LABEL[a.status]}
              {s.suspendedReason && ` (${s.suspendedReason})`}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Mesi gratis fino al</dt>
            <dd className="font-medium">{date(s.freeUntil)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Utenti</dt>
            <dd className="tabular-nums">{ofLimit(a.usage.users, a.limits.users)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Contatti</dt>
            <dd className="tabular-nums">{ofLimit(a.usage.contacts, a.limits.contacts)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Email del mese</dt>
            <dd className="tabular-nums">{ofLimit(a.usage.emailsMonth, a.limits.emailsMonth)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Crediti IA del mese</dt>
            <dd className="tabular-nums">
              {ofLimit(a.aiCredits, a.limits.aiCredits)} · costo stimato {usd(a.aiCostMicroUsd)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Cliente Stripe</dt>
            <dd>{s.stripeCustomerId ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Accesso dell’assistenza</dt>
            <dd>{a.supportUntil ? `fino al ${formatDateTime(a.supportUntil)}` : 'non dato'}</dd>
          </div>
        </dl>
      </Panel>
      <AccountActions
        accountId={a.id}
        plan={a.planKey}
        period={s.period}
        suspended={a.status === 'suspended'}
        canEnter={!!a.supportUntil}
        custom={s.customLimits ?? {}}
        growth={a.growth}
      />
      <Panel title="Eventi di pagamento">
        {a.events.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nessun evento da Stripe.</p>
        ) : (
          <ul className="divide-y text-sm">
            {a.events.map(e => (
              <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-mono">{e.type}</span>
                <span className="text-muted-foreground">{formatDateTime(e.occurredAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  )
}
