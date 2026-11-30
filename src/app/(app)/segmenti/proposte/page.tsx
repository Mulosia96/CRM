import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { assistantStateFor } from '@/features/ai/state'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { SegmentProposals } from './segment-proposals'

export const metadata = { title: 'Gruppi proposti' }

/** Proposed groups (plan tappa 9, Task 8): the AI sees only numbers, the CRM checks and counts each group. */
export default async function ProposedSegmentsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'segments', 'edit')
  const assistant = await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })
  if (!assistant.show) notFound()
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/segmenti', label: 'Segmenti' }}
        title="Gruppi proposti"
        description="L’assistente guarda solo i numeri della tua attività, mai i nomi o le email, e ti propone gruppi di clienti utili. Tu scegli quali salvare come segmenti."
        help="/guida/assistente"
      />
      <SegmentProposals />
    </div>
  )
}
