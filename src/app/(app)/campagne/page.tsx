import Link from 'next/link'
import { Palette, Plus } from 'lucide-react'
import { CampaignStatusBadge } from '@/components/campaigns/campaign-status'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { listCampaigns } from '@/features/campaigns/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { formatDateTime } from '@/lib/format'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Email e campagne' }

export default async function CampaignsPage({ searchParams }: PageProps<'/campagne'>) {
  const ctx = await getAppContext()
  guard(ctx, 'campaigns')
  const { stato } = await searchParams
  const all = await withUserDb(ctx.userId, tx => listCampaigns(tx, ctx.account.id))
  const rows = typeof stato === 'string' ? all.filter(c => c.status === stato) : all
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        help="/guida/email"
        title="Email e campagne"
        description="Le email a molte persone: una lista, un segmento o tutti e due. Prima di ogni invio vedi a chi parte."
        actions={
          <>
            {can(ctx.role, 'campaigns', 'edit') && (
              <Button nativeButton={false} render={<Link href="/campagne/nuova" />}>
                <Plus aria-hidden />
                Nuova campagna
              </Button>
            )}
            <Button variant="outline" nativeButton={false} render={<Link href="/campagne/stile" />}>
              <Palette aria-hidden />
              Stile delle email
            </Button>
          </>
        }
      />
      <Panel className="p-0">
        {rows.length === 0 ? (
          <EmptyState
            title={stato ? 'Nessuna campagna in questo stato.' : 'Ancora nessuna campagna.'}
            text="Parti da un modello pronto: in pochi minuti la tua prima email è pronta."
          />
        ) : (
          <ul className="divide-y">
            {rows.map(c => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Link href={c.status === 'draft' ? `/campagne/${c.id}/modifica` : `/campagne/${c.id}`} className="min-w-0 flex-1 hover:underline">
                  <span className="block font-medium">{c.name}</span>
                  <span className="block text-sm text-muted-foreground">{c.subject}</span>
                </Link>
                <CampaignStatusBadge status={c.status} scheduledAt={c.scheduledAt} sentAt={c.sentAt} />
                <span className="text-sm text-muted-foreground tabular-nums">{formatDateTime(c.sentAt ?? c.updatedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
