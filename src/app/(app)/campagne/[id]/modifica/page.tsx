import { notFound, redirect } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { withUserDb } from '@/db/client'
import { contentOf, getCampaign } from '@/features/campaigns/service'
import { cleanBlocks } from '@/features/email/sanitize'
import { listMailingLists } from '@/features/mailing-lists/service'
import { listSegments } from '@/features/segments/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { CampaignEditor } from './campaign-editor'
import { formatDateTime } from '@/lib/format'
import { assistantStateFor } from '@/features/ai/state'

export const metadata = { title: 'Modifica campagna' }

const UUID = /^[0-9a-f-]{36}$/i

export default async function EditCampaignPage({ params }: PageProps<'/campagne/[id]/modifica'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'campaigns')
  const data = await withUserDb(ctx.userId, async tx => {
    const campaign = await getCampaign(tx, ctx.account.id, id)
    if (!campaign) return null
    return { campaign, lists: await listMailingLists(tx, ctx.account.id), segments: await listSegments(tx, ctx.account.id, 'contact') }
  })
  if (!data) notFound()
  const { campaign, lists, segments } = data
  // An approved issue of a newsletter can still be changed: saving takes the approval away.
  const approvedIssue = !!campaign.automationId && campaign.status === 'scheduled'
  if (campaign.status !== 'draft' && !approvedIssue) redirect(`/campagne/${id}`)
  const content = contentOf(campaign)
  const assistant = await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: `/campagne`, label: 'Tutte le campagne' }}
        title={campaign.name}
        description={
          campaign.automationId
            ? `Uscita della newsletter: parte ${campaign.scheduledAt ? `il ${formatDateTime(campaign.scheduledAt)}` : 'alla sua ora'} solo se qualcuno la approva dal riepilogo.`
            : 'Bozza: nessuno la riceve finché non la invii.'
        }
      />
      {approvedIssue && (
        <p role="status" className="rounded-lg border border-warning/60 bg-warning/10 p-3 text-sm">
          Questa uscita è approvata. Se la cambi, torna da approvare.
        </p>
      )}
      {campaign.sendError && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          La campagna programmata non è partita ed è tornata bozza: {campaign.sendError}. Controlla chi la riceve, poi riprogrammala dal riepilogo.
        </p>
      )}
      {/* Cleaned again before it reaches the page: whatever path the content took, no script runs in the editor. */}
      <CampaignEditor
        id={campaign.id}
        name={campaign.name}
        initial={{ ...content, blocks: cleanBlocks(content.blocks) }}
        audience={campaign.audience}
        lists={lists.map(l => ({ id: l.id, name: l.name, detail: l.subscribed === 1 ? '1 iscritto' : `${l.subscribed} iscritti` }))}
        segments={segments.map(s => ({ id: s.id, name: s.name }))}
        canEdit={can(ctx.role, 'campaigns', 'edit')}
        ai={assistant.show}
      />
    </div>
  )
}
