import { guard } from '@/lib/guard'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { listCustomFields } from '@/features/custom-fields/service'
import { getAppContext } from '@/lib/context'
import { FieldsManager } from './fields-manager'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Campi personalizzati' }

export default async function CustomFieldsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'settings')
  const fields = await withUserDb(ctx.userId, async tx => [
    ...(await listCustomFields(tx, ctx.account.id, 'contact')),
    ...(await listCustomFields(tx, ctx.account.id, 'company')),
  ])
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title={<>Campi personalizzati</>}
        description={<>Le informazioni in più che servono al tuo lavoro, per esempio “Allergie” o “Tipo di impianto”.</>}
      />
      <FieldsManager fields={fields} canEdit={can(ctx.role, 'settings', 'edit')} />
    </div>
  )
}
