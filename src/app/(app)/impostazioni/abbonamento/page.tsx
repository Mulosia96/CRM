import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { billingPageFor } from '@/features/billing/service'
import { getAppContext } from '@/lib/context'
import { currentServiceCtx } from '@/lib/service-ctx'
import { PaymentWait } from './payment-wait'
import { PlanChooser } from './plan-chooser'
import { PortalButton } from './portal-button'
import { aiRoomFor } from '@/features/ai/credits'

export const metadata = { title: 'Abbonamento' }

const date = (d: Date) => d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' })
const number = (n: number) => n.toLocaleString('it-IT')

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0
  const tone = pct >= 100 ? 'bg-destructive' : pct >= 80 ? 'bg-warning' : 'bg-primary'
  return (
    <div className="space-y-1">
      <div className="flex justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="text-muted-foreground tabular-nums">{limit ? `${number(used)} di ${number(limit)}` : `${number(used)}, senza limite`}</span>
      </div>
      {limit && (
        <div
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={Math.min(used, limit)}
        >
          <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  )
}

export default async function SubscriptionPage({ searchParams }: PageProps<'/impostazioni/abbonamento'>) {
  const ctx = await getAppContext()
  const back = { href: '/impostazioni', label: 'Impostazioni' }
  if (!ctx.role.owner)
    return (
      <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
        <PageHeader back={back} title="Abbonamento" description="Il piano lo gestisce il titolare dell’attività." />
      </div>
    )
  const r = await billingPageFor(await currentServiceCtx())
  if (!r.ok) throw new Error(r.error)
  const { subscription: s, summary, usage, plans, provider, hasPayment, paymentPending } = r.data
  const { esito } = await searchParams
  const ai = await aiRoomFor(ctx.account.id)
  const renewal = s.cancelAt ?? s.currentPeriodEnd
  // The plan and the date have their own lines: the state says only what is left.
  const stateWord = s.status === 'active' && summary.label.startsWith(`Piano ${s.planName}, `) ? (s.cancelAt ? 'Disdetto' : 'Attivo') : summary.label
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={back}
        help="/guida/abbonamento"
        title="Abbonamento"
        description={`Il piano del CRM di ${ctx.account.name}, i pagamenti e le ricevute.`}
      />
      {esito === 'pagato' && <PaymentWait />}
      {esito === 'annullato' && <p className="rounded-xl border bg-card p-3 text-sm">Il pagamento non è stato fatto: il piano non è cambiato.</p>}
      <Panel title="Il tuo piano" actions={hasPayment && <PortalButton />}>
        <dl className="grid gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-muted-foreground">Piano</dt>
            <dd className="font-medium">
              {s.planName}
              {s.status !== 'trialing' && (s.period === 'year' ? ', annuale' : ', mensile')}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Stato</dt>
            <dd className="font-medium">{stateWord}</dd>
          </div>
          {renewal && s.status !== 'trialing' && (
            <div>
              <dt className="text-sm text-muted-foreground">{s.cancelAt ? 'Attivo fino al' : 'Prossimo rinnovo'}</dt>
              <dd className="font-medium">{date(renewal)}</dd>
            </div>
          )}
        </dl>
        {!summary.writable && (
          <p className="mt-3 text-sm">
            Puoi sempre{' '}
            <Link href="/impostazioni/esporta" className="font-medium text-primary underline-offset-4 hover:underline">
              scaricare tutti i tuoi dati
            </Link>
            .
          </p>
        )}
        {paymentPending && (
          <p className="mt-3 text-sm text-muted-foreground">
            L’addebito sul conto è in corso: la banca lo conferma in qualche giorno. Intanto il CRM funziona.
          </p>
        )}
      </Panel>
      <Panel title="Quanto usi">
        <div className="space-y-3">
          <UsageBar label="Utenti" used={usage.users} limit={s.limits.users} />
          <UsageBar label="Contatti (persone e aziende)" used={usage.contacts} limit={s.limits.contacts} />
          <UsageBar label="Email di questo mese" used={usage.emailsMonth} limit={s.limits.emailsMonth} />
          {ai.limit !== 0 && <UsageBar label="Crediti IA di questo mese" used={ai.used} limit={ai.limit} />}
        </div>
      </Panel>
      <PlanChooser
        plans={plans}
        current={s.status === 'active' || s.status === 'past_due' ? { plan: s.planKey, period: s.period } : null}
        reactivate={s.status === 'cancelled'}
        hasPayment={hasPayment}
        fake={provider === 'fake'}
      />
    </div>
  )
}
