import { PageHeader } from '@/components/layout/page-header'
import { CatalogManager } from '@/components/sales/catalog-manager'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { listCatalog, UNITS } from '@/features/sales/catalog'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Catalogo' }

export default async function CatalogPage() {
  const ctx = await getAppContext()
  guard(ctx, 'sales')
  const items = await withUserDb(ctx.userId, tx => listCatalog(tx, ctx.account.id))
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/trattative', label: 'Trattative' }}
        title="Catalogo"
        description="I prodotti e i servizi che metti nei preventivi, con il prezzo IVA esclusa."
      />
      <CatalogManager items={items} units={UNITS} canEdit={can(ctx.role, 'sales', 'edit')} />
    </div>
  )
}
