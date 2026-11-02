import { guard } from '@/lib/guard'
import { withUserDb } from '@/db/client'
import { listTags } from '@/features/tags/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { TagsManager } from './tags-manager'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Etichette' }

export default async function TagsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'settings')
  const tags = await withUserDb(ctx.userId, tx => listTags(tx, ctx.account.id))
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title={<>Etichette</>}
        description={<>Etichette colorate per classificare persone e aziende, per esempio “VIP” o “Fornitore”.</>}
      />
      <TagsManager tags={tags} canManage={can(ctx.role, 'settings', 'edit')} />
    </div>
  )
}
