import { guard } from '@/lib/guard'
import { can } from '@/features/members/permissions'
import { withUserDb } from '@/db/client'
import { listRecentOperations, listTrash } from '@/features/bulk-ops/service'
import { getAppContext } from '@/lib/context'
import { TrashView } from './trash-view'

export const metadata = { title: 'Cestino' }

export default async function TrashPage() {
  const ctx = await getAppContext()
  guard(ctx, 'contacts')
  const { items, operations } = await withUserDb(ctx.userId, async tx => ({
    items: await listTrash(tx, ctx.account.id),
    operations: await listRecentOperations(tx, ctx.account.id),
  }))
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Cestino</h1>
      <TrashView
        items={items.map(i => ({ ...i, deletedAt: i.deletedAt.toISOString() }))}
        operations={operations.map(o => ({ id: o.id, summary: o.summary, createdAt: o.createdAt.toISOString(), itemCount: o.itemCount }))}
        isOwner={can(ctx.role, 'contacts', 'delete')}
      />
    </div>
  )
}
