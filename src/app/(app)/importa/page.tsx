import { guard } from '@/lib/guard'
import { can } from '@/features/members/permissions'
import { listMailingLists } from '@/features/mailing-lists/service'
import { withUserDb } from '@/db/client'
import { listCustomFields } from '@/features/custom-fields/service'
import { listTags } from '@/features/tags/service'
import { getAppContext } from '@/lib/context'
import { ImportWizard } from './import-wizard'
import { uploadInfoFor } from '@/features/import/service'
import { currentServiceCtx } from '@/lib/service-ctx'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Importa' }

export default async function ImportPage({ searchParams }: PageProps<'/importa'>) {
  const ctx = await getAppContext()
  guard(ctx, 'contacts', 'edit')
  const { tipo, caricamento } = await searchParams
  const initialUpload = typeof caricamento === 'string' ? await uploadInfoFor(await currentServiceCtx(), caricamento) : null
  const data = await withUserDb(ctx.userId, async tx => ({
    contactDefs: await listCustomFields(tx, ctx.account.id, 'contact'),
    companyDefs: await listCustomFields(tx, ctx.account.id, 'company'),
    tags: await listTags(tx, ctx.account.id),
    mailingLists: ctx.account.modules.campaigns && can(ctx.role, 'lists', 'edit') ? await listMailingLists(tx, ctx.account.id) : [],
  }))
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader
        help="/guida/import-export"
        title="Importa"
        description="Porta nel CRM i clienti che hai in Excel o in un altro programma. Potrai annullare l’import per 30 giorni."
      />
      <ImportWizard
        initialKind={tipo === 'aziende' ? 'company' : 'contact'}
        defs={{ contact: data.contactDefs, company: data.companyDefs }}
        tags={data.tags}
        mailingLists={data.mailingLists.map(l => ({ id: l.id, name: l.name }))}
        initialUpload={initialUpload}
      />
    </div>
  )
}
