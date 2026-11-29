import { guard } from '@/lib/guard'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { listSiteKeys, SITE_KEY_GRANTS } from '@/features/sites/service'
import { getAppContext } from '@/lib/context'
import { SiteKeysManager } from './site-keys-manager'
import { HeldRequests } from './held-requests'
import { listHeldFor } from '@/features/billing/held'
import { formatDateTime } from '@/lib/format'
import { currentServiceCtx } from '@/lib/service-ctx'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Siti collegati' }

export default async function SiteKeysPage() {
  const ctx = await getAppContext()
  guard(ctx, 'sites')
  const keys = await withUserDb(ctx.userId, tx => listSiteKeys(tx, ctx.account.id))
  const held = ctx.role.owner ? await listHeldFor(await currentServiceCtx()) : { rows: [], total: 0 }
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/impostazioni', label: 'Impostazioni' }}
        title={<>Siti collegati</>}
        description={
          <>Ogni sito collegato al CRM usa una chiave segreta per mandare clienti, ordini e punti. La chiave va solo nel server del sito, mai nelle pagine.</>
        }
      />
      <SiteKeysManager
        keys={keys.map(k => ({
          ...k,
          createdAt: k.createdAt.toISOString(),
          lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
          revokedAt: k.revokedAt?.toISOString() ?? null,
        }))}
        canManage={can(ctx.role, 'sites', 'edit')}
        canCreate={SITE_KEY_GRANTS.every(([area, action]) => can(ctx.role, area, action))}
      />
      {held.total > 0 && (
        <HeldRequests
          total={held.total}
          readOnly={!!ctx.role.readOnly}
          rows={held.rows.map(r => ({ id: r.id, summary: r.summary, when: formatDateTime(r.receivedAt), reason: r.reason }))}
        />
      )}
    </div>
  )
}
