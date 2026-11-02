import { guard } from '@/lib/guard'
import { withUserDb } from '@/db/client'
import { listCustomFields } from '@/features/custom-fields/service'
import { listTags } from '@/features/tags/service'
import { getAppContext } from '@/lib/context'
import { ImportWizard } from './import-wizard'

export const metadata = { title: 'Importa' }

export default async function ImportPage({ searchParams }: PageProps<'/importa'>) {
  const ctx = await getAppContext()
  guard(ctx, 'contacts', 'edit')
  const { tipo } = await searchParams
  const data = await withUserDb(ctx.userId, async tx => ({
    contactDefs: await listCustomFields(tx, ctx.account.id, 'contact'),
    companyDefs: await listCustomFields(tx, ctx.account.id, 'company'),
    tags: await listTags(tx, ctx.account.id),
  }))
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Importa</h1>
        <p className="text-muted-foreground">Porta nel CRM i clienti che hai in Excel o in un altro programma. Potrai annullare l’import per 30 giorni.</p>
      </div>
      <ImportWizard initialKind={tipo === 'aziende' ? 'company' : 'contact'} defs={{ contact: data.contactDefs, company: data.companyDefs }} tags={data.tags} />
    </div>
  )
}
