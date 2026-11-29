import { guard } from '@/lib/guard'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { listPipelines } from '@/features/sales/pipelines'
import { getAppContext } from '@/lib/context'
import { PageHeader } from '@/components/layout/page-header'
import { PipelinesManager } from './pipelines-manager'

export const metadata = { title: 'Percorsi di vendita' }

export default async function SalesSettingsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'sales')
  const pipelines = await withUserDb(ctx.userId, tx => listPipelines(tx, ctx.account.id))
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title={<>Percorsi di vendita</>}
        description={
          <>
            Le fasi che una trattativa attraversa, dal primo contatto a “Vinta” o “Persa”. La probabilità serve al “valore pesato” dei report.
          </>
        }
      />
      <PipelinesManager pipelines={pipelines} canManage={can(ctx.role, 'settings', 'edit')} />
    </div>
  )
}
