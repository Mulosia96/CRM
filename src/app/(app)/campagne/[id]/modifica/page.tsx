import { notFound, redirect } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { withUserDb } from '@/db/client'
import { contentOf, getCampaign } from '@/features/campaigns/service'
import { cleanBlocks } from '@/features/email/sanitize'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { CampaignEditor } from './campaign-editor'

export const metadata = { title: 'Modifica campagna' }

const UUID = /^[0-9a-f-]{36}$/i

export default async function EditCampaignPage({ params }: PageProps<'/campagne/[id]/modifica'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'campaigns')
  const campaign = await withUserDb(ctx.userId, tx => getCampaign(tx, ctx.account.id, id))
  if (!campaign) notFound()
  if (campaign.status !== 'draft') redirect(`/campagne/${id}`)
  const content = contentOf(campaign)
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: `/campagne`, label: 'Tutte le campagne' }} title={campaign.name} description="Bozza: nessuno la riceve finché non la invii." />
      {/* Cleaned again before it reaches the page: whatever path the content took, no script runs in the editor. */}
      <CampaignEditor
        id={campaign.id}
        name={campaign.name}
        initial={{ ...content, blocks: cleanBlocks(content.blocks) }}
        canEdit={can(ctx.role, 'campaigns', 'edit')}
      />
    </div>
  )
}
