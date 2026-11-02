import { guard } from '@/lib/guard'
import { can } from '@/features/members/permissions'
import { withUserDb } from '@/db/client'
import { listRecentOperations, listTrash } from '@/features/bulk-ops/service'
import { getAppContext } from '@/lib/context'
import { TrashView } from './trash-view'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Cestino' }

export default async function TrashPage() {
  const ctx = await getAppContext()
  guard(ctx, 'contacts')
  const { items, operations } = await withUserDb(ctx.userId, async tx => ({
    items: await listTrash(tx, ctx.account.id),
    operations: await listRecentOperations(tx, ctx.account.id),
  }))
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader title="Cestino" description="Contatti e aziende eliminati, e le operazioni di massa che puoi ancora annullare." />
      <TrashView
        items={items.map(i => ({ ...i, deletedAt: i.deletedAt.toISOString() }))}
        operations={operations.map(o => ({ id: o.id, summary: o.summary, createdAt: o.createdAt.toISOString(), itemCount: o.itemCount }))}
        isOwner={can(ctx.role, 'contacts', 'delete')}
      />
    </div>
  )
}
