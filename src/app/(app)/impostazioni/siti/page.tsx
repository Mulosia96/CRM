import { guard } from '@/lib/guard'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { listSiteKeys } from '@/features/sites/service'
import { getAppContext } from '@/lib/context'
import { SiteKeysManager } from './site-keys-manager'

export const metadata = { title: 'Siti collegati' }

export default async function SiteKeysPage() {
  const ctx = await getAppContext()
  guard(ctx, 'sites')
  const keys = await withUserDb(ctx.userId, tx => listSiteKeys(tx, ctx.account.id))
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Siti collegati</h1>
        <p className="text-muted-foreground">
          Ogni sito collegato al CRM usa una chiave segreta per mandare clienti, ordini e punti. La chiave va solo nel server del sito, mai nelle pagine.
        </p>
      </div>
      <SiteKeysManager
        keys={keys.map(k => ({
          ...k,
          createdAt: k.createdAt.toISOString(),
          lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
          revokedAt: k.revokedAt?.toISOString() ?? null,
        }))}
        canManage={can(ctx.role, 'sites', 'edit')}
      />
    </div>
  )
}
