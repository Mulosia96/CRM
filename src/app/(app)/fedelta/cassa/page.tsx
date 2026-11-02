import { guard } from '@/lib/guard'
import { getAppContext } from '@/lib/context'
import { CashDesk } from './cash-desk'

export const metadata = { title: 'Cassa fedeltà' }

export default async function CashDeskPage() {
  const ctx = await getAppContext()
  guard(ctx, 'loyalty_desk')
  return (
    <div className="space-y-4 p-4">
      <h1 className="text-center text-2xl font-semibold">Cassa fedeltà</h1>
      <CashDesk />
    </div>
  )
}
