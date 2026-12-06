import { PageHeader } from '@/components/layout/page-header'
import { ProductForm } from '@/components/products/product-form'
import { withUserDb } from '@/db/client'
import { hasProductPricing } from '@/features/billing/limits'
import { listCategories, listPriceLists, UNITS } from '@/features/products/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Nuovo prodotto' }

export default async function NewProductPage() {
  const ctx = await getAppContext()
  guard(ctx, 'products', 'edit')
  const pricing = await hasProductPricing(ctx.account.id)
  const [categories, lists] = await withUserDb(ctx.userId, tx =>
    Promise.all([listCategories(tx, ctx.account.id), pricing ? listPriceLists(tx, ctx.account.id) : Promise.resolve([])]),
  )
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/prodotti', label: 'Prodotti' }} title="Nuovo prodotto" description="Prezzi IVA esclusa: l’IVA si aggiunge nei preventivi." />
      <ProductForm
        initial={{ id: null, name: '', code: null, category: null, description: null, unitPriceCents: null, costCents: null, vatRate: 22, vatNote: null, unit: null, prices: {} }}
        units={UNITS}
        categories={categories}
        pricing={pricing}
        priceLists={lists}
        canEdit
      />
    </div>
  )
}
