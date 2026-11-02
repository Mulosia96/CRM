import { guard } from '@/lib/guard'
import { withUserDb } from '@/db/client'
import { listTags } from '@/features/tags/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { TagsManager } from './tags-manager'

export const metadata = { title: 'Etichette' }

export default async function TagsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'settings')
  const tags = await withUserDb(ctx.userId, tx => listTags(tx, ctx.account.id))
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Etichette</h1>
        <p className="text-muted-foreground">Etichette colorate per classificare persone e aziende, per esempio “VIP” o “Fornitore”.</p>
      </div>
      <TagsManager tags={tags} canManage={can(ctx.role, 'settings', 'edit')} />
    </div>
  )
}
