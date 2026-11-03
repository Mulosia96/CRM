import { notFound, redirect } from 'next/navigation'
import { campaignStatusLabel, isWaiting } from '@/components/campaigns/campaign-status'
import { PageHeader } from '@/components/layout/page-header'
import { withUserDb } from '@/db/client'
import { getCampaign } from '@/features/campaigns/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { CancelScheduled } from './cancel-scheduled'

export const metadata = { title: 'Campagna' }

const UUID = /^[0-9a-f-]{36}$/i

/** A campaign that left or is about to: its state (the results come with the report). */
export default async function CampaignPage({ params }: PageProps<'/campagne/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'campaigns')
  const campaign = await withUserDb(ctx.userId, tx => getCampaign(tx, ctx.account.id, id))
  if (!campaign) notFound()
  if (campaign.status === 'draft') redirect(`/campagne/${id}/modifica`)
  const due = isWaiting(campaign)
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/campagne', label: 'Tutte le campagne' }}
        title={campaign.name}
        description={campaign.subject}
        actions={due && can(ctx.role, 'campaigns', 'send') && <CancelScheduled id={campaign.id} />}
      />
      <p role="status" className="text-lg font-medium">
        {campaignStatusLabel(campaign)}
      </p>
    </div>
  )
}
