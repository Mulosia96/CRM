import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { DealForm } from '@/components/sales/deal-form'
import { withUserDb } from '@/db/client'
import { listMembers } from '@/features/members/service'
import { getDeal } from '@/features/sales/deals'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Modifica la trattativa' }

export default async function EditDealPage({ params }: PageProps<'/trattative/[id]/modifica'>) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'sales', 'edit')
  const deal = await withUserDb(ctx.userId, tx => getDeal(tx, ctx.account.id, id))
  if (!deal) notFound()
  const members = await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: `/trattative/${id}`, label: deal.title }} title="Modifica la trattativa" />
      <DealForm
        dealId={id}
        members={members}
        pipelines={[]}
        initial={{
          title: deal.title,
          valueCents: deal.valueCents,
          expectedCloseOn: deal.expectedCloseOn,
          ownerUserId: deal.ownerUserId,
          contact: deal.contactId ? { id: deal.contactId, label: deal.contactName ?? deal.customer ?? 'Persona' } : null,
          company: deal.companyId ? { id: deal.companyId, label: deal.companyName ?? 'Azienda' } : null,
        }}
      />
    </div>
  )
}
