import { guard } from '@/lib/guard'
import { getAppContext } from '@/lib/context'
import { CashDesk } from './cash-desk'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Cassa fedeltà' }

export default async function CashDeskPage() {
  const ctx = await getAppContext()
  guard(ctx, 'loyalty_desk')
  return (
    <div className="mx-auto max-w-xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/fedelta', label: 'Fedeltà' }} title="Cassa fedeltà" />
      <CashDesk />
    </div>
  )
}
