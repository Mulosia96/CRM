import { notFound, redirect } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { billingProvider } from '@/features/billing/provider'
import { getAppContext } from '@/lib/context'
import { FakeCheckout } from './fake-checkout'

export const metadata = { title: 'Paga (prova)' }

/** The fake Stripe Checkout (plan tappa 8, Task 3, Step 5): only in development, tests and the online trial. */
export default async function FakeCheckoutPage({ searchParams }: PageProps<'/impostazioni/abbonamento/prova-pagamento'>) {
  if (billingProvider() !== 'fake') notFound()
  const ctx = await getAppContext()
  if (!ctx.role.owner) redirect('/accesso-negato')
  const { piano, periodo, codice } = await searchParams
  const plan = piano === 'base' || piano === 'pro' ? piano : null
  const period = periodo === 'year' ? 'year' : 'month'
  if (!plan) notFound()
  return (
    <div className="mx-auto max-w-xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni/abbonamento', label: 'Abbonamento' }}
        title="Paga (prova)"
        description="Questa pagina sostituisce quella di Stripe mentre il pagamento vero non è collegato: nessun addebito."
      />
      <FakeCheckout plan={plan} period={period} code={typeof codice === 'string' ? codice : null} />
    </div>
  )
}
