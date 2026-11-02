import { guard } from '@/lib/guard'
import { CompanyForm, EMPTY_COMPANY } from '@/components/companies/company-form'
import { withUserDb } from '@/db/client'
import { listCustomFields } from '@/features/custom-fields/service'
import { getAppContext } from '@/lib/context'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Nuova azienda' }

export default async function NewCompanyPage() {
  const ctx = await getAppContext()
  guard(ctx, 'contacts', 'edit')
  const defs = await withUserDb(ctx.userId, tx => listCustomFields(tx, ctx.account.id, 'company'))
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/aziende', label: 'Tutte le aziende' }} title="Nuova azienda" />
      <CompanyForm initial={EMPTY_COMPANY} customDefs={defs} />
    </div>
  )
}
