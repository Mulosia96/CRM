import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { withUserDb } from '@/db/client'
import { listOccasions } from '@/features/events/own-occasions'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { OccasionsEditor } from './occasions-editor'

export const metadata = { title: 'Ricorrenze' }

export default async function OccasionsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'campaigns')
  const occasions = await withUserDb(ctx.userId, tx => listOccasions(tx, ctx.account.id))
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title="Ricorrenze"
        description="Le date della tua attività, ogni anno: 21 giorni prima te le ricordiamo nella pagina iniziale, insieme a quelle del calendario italiano."
      />
      <Panel>
        <OccasionsEditor occasions={occasions} canEdit={can(ctx.role, 'campaigns', 'edit')} />
      </Panel>
    </div>
  )
}
