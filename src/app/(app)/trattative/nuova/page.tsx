import { PageHeader } from '@/components/layout/page-header'
import { DealForm } from '@/components/sales/deal-form'
import { withUserDb } from '@/db/client'
import { getCompany } from '@/features/companies/service'
import { getContact } from '@/features/contacts/service'
import { listMembers } from '@/features/members/service'
import { listPipelines } from '@/features/sales/pipelines'
import { getAppContext } from '@/lib/context'
import { personName } from '@/lib/format'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Nuova trattativa' }

const UUID = /^[0-9a-f-]{36}$/i
const one = (v: string | string[] | undefined) => (typeof v === 'string' && UUID.test(v) ? v : null)

export default async function NewDealPage({ searchParams }: PageProps<'/trattative/nuova'>) {
  const ctx = await getAppContext()
  guard(ctx, 'sales', 'edit')
  const sp = await searchParams
  const contactId = one(sp.contatto)
  const companyId = one(sp.azienda)
  const members = await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  const { pipelines, contact, company } = await withUserDb(ctx.userId, async tx => ({
    pipelines: await listPipelines(tx, ctx.account.id),
    contact: contactId ? await getContact(tx, ctx.account.id, contactId) : null,
    company: companyId ? await getCompany(tx, ctx.account.id, companyId) : null,
  }))
  const chosen = one(sp.percorso)
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/trattative', label: 'Trattative' }} title="Nuova trattativa" />
      <DealForm
        members={members}
        pipelines={pipelines.map(p => ({ id: p.id, name: p.name }))}
        initial={{
          title: '',
          valueCents: 0,
          expectedCloseOn: null,
          ownerUserId: ctx.userId,
          contact: contact ? { id: contact.id, label: personName(contact) || contact.email || 'Persona' } : null,
          company: company ? { id: company.id, label: company.name } : null,
          pipelineId: pipelines.find(p => p.id === chosen)?.id,
        }}
      />
    </div>
  )
}
