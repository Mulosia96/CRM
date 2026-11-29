import { PageHeader } from '@/components/layout/page-header'
import { listPlans } from '@/features/admin/service'
import { PlanEditor } from './plan-editor'

export const metadata = { title: 'Piani' }

export default async function PanelPlansPage() {
  const plans = await listPlans()
  return (
    <>
      <PageHeader
        title="Piani"
        description="I prezzi mostrati nel CRM (IVA esclusa) e i limiti. Il prezzo che si paga è quello dei prezzi in Stripe: se cambi un prezzo qui, cambialo anche in Stripe (docs/stripe.md)."
      />
      <div className="grid gap-4 md:grid-cols-2">
        {plans.map(p => (
          <PlanEditor key={p.key} plan={{ key: p.key, name: p.name, monthlyCents: p.monthlyCents, yearlyCents: p.yearlyCents, limits: p.limits }} />
        ))}
      </div>
    </>
  )
}
