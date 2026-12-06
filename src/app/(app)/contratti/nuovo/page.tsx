import { notFound } from 'next/navigation'
import { ContractForm } from '@/components/contracts/contract-form'
import { PageHeader } from '@/components/layout/page-header'
import { withUserDb } from '@/db/client'
import { endAfter } from '@/features/contracts/dates'
import { pickedCustomer } from '@/features/contracts/form-values'
import { contractKinds, draftFromDeal } from '@/features/contracts/service'
import { listMembers } from '@/features/members/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { romeDay } from '@/lib/rome-time'

export const metadata = { title: 'Nuovo contratto' }

const UUID = /^[0-9a-f-]{36}$/i
const one = (v: string | string[] | undefined) => (typeof v === 'string' && UUID.test(v) ? v : null)

/** /contratti/nuovo, also from a won deal (?trattativa=) or from a person or company page (?contatto=, ?azienda=). */
export default async function NewContractPage({ searchParams }: PageProps<'/contratti/nuovo'>) {
  const ctx = await getAppContext()
  if (!ctx.account.modules.contracts) notFound()
  guard(ctx, 'sales', 'edit')
  const sp = await searchParams
  const members = await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  const { draft, picked, kinds } = await withUserDb(ctx.userId, async tx => {
    const draft = one(sp.trattativa) ? await draftFromDeal(tx, ctx.account.id, one(sp.trattativa)!) : null
    return {
      draft,
      picked: await pickedCustomer(tx, ctx.account.id, draft?.contactId ?? one(sp.contatto), draft?.companyId ?? one(sp.azienda)),
      kinds: await contractKinds(tx, ctx.account.id),
    }
  })
  const startsOn = romeDay(new Date())
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={draft ? { href: `/trattative/${draft.dealId}`, label: 'Trattativa' } : { href: '/contratti', label: 'Contratti' }}
        title="Nuovo contratto"
        description={draft ? `Dalla trattativa “${draft.title}”: controlla i dati, scegli le date e salva.` : undefined}
      />
      <ContractForm
        members={members}
        kinds={kinds}
        initial={{
          title: draft?.title ?? '',
          kind: 'Manutenzione',
          ...picked,
          valueCents: draft?.valueCents ?? 0,
          frequency: 'year',
          signedOn: null,
          startsOn,
          endsOn: endAfter(startsOn, 12),
          tacitRenewal: true,
          renewalMonths: null,
          noticeDays: 60,
          alertDays: [60, 30],
          noticeAlertDays: 15,
          ownerUserId: ctx.userId,
          status: 'active',
          dealId: draft?.dealId ?? null,
          quoteId: draft?.quoteId ?? null,
          notes: null,
        }}
      />
    </div>
  )
}
