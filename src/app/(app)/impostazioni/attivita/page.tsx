import { PageHeader } from '@/components/layout/page-header'
import { withUserDb } from '@/db/client'
import { getBusiness } from '@/features/accounts/business'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { BusinessForm } from './business-form'

export const metadata = { title: 'Dati dell’attività' }

export default async function BusinessPage() {
  const ctx = await getAppContext()
  guard(ctx, 'settings')
  const business = await withUserDb(ctx.userId, tx => getBusiness(tx, ctx.account.id))
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title="Dati dell’attività"
        description="Quello che si stampa in cima e in fondo a ogni preventivo. Un preventivo già inviato non cambia."
      />
      <BusinessForm initial={business} canEdit={can(ctx.role, 'settings', 'edit')} />
    </div>
  )
}
