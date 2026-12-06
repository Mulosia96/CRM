import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { ProductForm } from '@/components/products/product-form'
import { ProductImage, ProductStatus } from '@/components/products/product-side'
import { SocialPostsBox } from '@/components/social/posts-box'
import { postsOf } from '@/features/social/service'
import { withUserDb } from '@/db/client'
import { hasProductPricing } from '@/features/billing/limits'
import { can } from '@/features/members/permissions'
import { getProduct, listCategories, listPriceLists, pricesOf, productImageUrl, productUse, UNITS } from '@/features/products/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { formatEuro } from '@/lib/money'

export const metadata = { title: 'Prodotto' }

const UUID = /^[0-9a-f-]{36}$/i

export default async function ProductPage({ params }: PageProps<'/prodotti/[id]'>) {
  const ctx = await getAppContext()
  guard(ctx, 'products')
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const pricing = await hasProductPricing(ctx.account.id)
  const data = await withUserDb(ctx.userId, async tx => {
    const p = await getProduct(tx, ctx.account.id, id)
    if (!p) return null
    const [categories, lists, prices, use, posts] = await Promise.all([
      listCategories(tx, ctx.account.id),
      pricing ? listPriceLists(tx, ctx.account.id) : Promise.resolve([]),
      pricing ? pricesOf(tx, ctx.account.id, id) : Promise.resolve({}),
      productUse(tx, ctx.account.id, id, ctx.role),
      can(ctx.role, 'social', 'view') ? postsOf(tx, ctx.account.id, { productId: id }) : Promise.resolve(null),
    ])
    return { p, categories, lists, prices, use, posts }
  })
  if (!data) notFound()
  const { p, categories, lists, prices, use, posts } = data
  const canEdit = can(ctx.role, 'products', 'edit')

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/prodotti', label: 'Prodotti' }} title={p.name} description={[p.code, p.category].filter(Boolean).join(' · ') || undefined} />
      <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
        <Panel title="Dati del prodotto">
          <ProductForm
            initial={{ ...p, prices }}
            units={UNITS}
            categories={categories}
            pricing={pricing}
            priceLists={lists}
            canEdit={canEdit}
          />
        </Panel>
        <div className="space-y-4">
          <Panel title="Foto">
            <ProductImage id={p.id} url={productImageUrl(p.imagePath)} name={p.name} canEdit={canEdit} />
          </Panel>
          <Panel title="Dove è usato">
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
              {can(ctx.role, 'sales', 'view') && (
                <>
                  <dt className="text-muted-foreground">Preventivi</dt>
                  <dd className="tabular-nums">{use.quotes.toLocaleString('it-IT')}</dd>
                </>
              )}
              {can(ctx.role, 'orders', 'view') && (
                <>
                  <dt className="text-muted-foreground">Ordini</dt>
                  <dd className="tabular-nums">{use.orders.toLocaleString('it-IT')}</dd>
                  <dt className="text-muted-foreground">Venduti in 12 mesi</dt>
                  <dd className="tabular-nums">{use.sold12m.toLocaleString('it-IT')}</dd>
                  <dt className="text-muted-foreground">Incasso in 12 mesi</dt>
                  <dd className="tabular-nums">{formatEuro(use.revenue12mCents)}</dd>
                </>
              )}
            </dl>
          </Panel>
          {posts && <SocialPostsBox posts={posts} newHref={can(ctx.role, 'social', 'edit') ? `/social/nuovo?prodotto=${p.id}` : undefined} />}
          <Panel title="Stato">
            <ProductStatus id={p.id} active={p.active} canEdit={canEdit} canDelete={can(ctx.role, 'products', 'delete')} />
          </Panel>
        </div>
      </div>
    </div>
  )
}
