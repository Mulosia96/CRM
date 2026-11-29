import { notFound, redirect } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { billingPageFor } from '@/features/billing/service'
import { billingProvider } from '@/features/billing/provider'
import { getAppContext } from '@/lib/context'
import { currentServiceCtx } from '@/lib/service-ctx'
import { FakePortal } from './fake-portal'

export const metadata = { title: 'Portale dei pagamenti (prova)' }

/** The fake Stripe customer portal, plus what Stripe could do by itself later (renewals, failures). */
export default async function FakePortalPage() {
  if (billingProvider() !== 'fake') notFound()
  const ctx = await getAppContext()
  if (!ctx.role.owner) redirect('/accesso-negato')
  const r = await billingPageFor(await currentServiceCtx())
  if (!r.ok) throw new Error(r.error)
  const s = r.data.subscription
  return (
    <div className="mx-auto max-w-xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni/abbonamento', label: 'Abbonamento' }}
        title="Portale dei pagamenti (prova)"
        description="Al posto della pagina di Stripe: cambia piano, disdici o prova cosa succede ai rinnovi. Nessun addebito."
      />
      <FakePortal plan={s.planKey} period={s.period} cancelled={!!s.cancelAt} pending={r.data.paymentPending} />
    </div>
  )
}
