import { notFound } from 'next/navigation'
import { ContractForm } from '@/components/contracts/contract-form'
import { PageHeader } from '@/components/layout/page-header'
import { withUserDb } from '@/db/client'
import { pickedCustomer } from '@/features/contracts/form-values'
import { contractKinds, getContract } from '@/features/contracts/service'
import { listMembers } from '@/features/members/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Modifica il contratto' }

export default async function EditContractPage({ params }: PageProps<'/contratti/[id]/modifica'>) {
  const { id } = await params
  const ctx = await getAppContext()
  if (!ctx.account.modules.contracts) notFound()
  guard(ctx, 'sales', 'edit')
  const data = await withUserDb(ctx.userId, async tx => {
    const c = await getContract(tx, ctx.account.id, id)
    if (!c) return null
    return { c, picked: await pickedCustomer(tx, ctx.account.id, c.contactId, c.companyId), kinds: await contractKinds(tx, ctx.account.id) }
  })
  if (!data) notFound()
  const { c, picked, kinds } = data
  const members = await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: `/contratti/${c.id}`, label: c.title }} title="Modifica il contratto" />
      <ContractForm
        contractId={c.id}
        members={members}
        kinds={kinds}
        canActivate={c.status === 'draft'}
        initial={{
          title: c.title,
          kind: c.kind,
          ...picked,
          valueCents: c.valueCents,
          frequency: c.frequency,
          signedOn: c.signedOn,
          startsOn: c.startsOn,
          endsOn: c.endsOn,
          tacitRenewal: c.tacitRenewal,
          renewalMonths: c.renewalMonths,
          noticeDays: c.noticeDays,
          alertDays: c.alertDays,
          noticeAlertDays: c.noticeAlertDays,
          ownerUserId: c.ownerUserId,
          status: c.status === 'draft' ? 'draft' : 'active',
          dealId: c.deal?.id ?? null,
          quoteId: c.quote?.id ?? null,
          notes: c.notes,
        }}
      />
    </div>
  )
}
