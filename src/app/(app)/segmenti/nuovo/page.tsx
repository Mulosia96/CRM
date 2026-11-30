import { sql } from 'drizzle-orm'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { withUserDb } from '@/db/client'
import { companies } from '@/db/schema'
import { listProducts, bestSellers } from '@/features/products/service'
import { can } from '@/features/members/permissions'
import { fieldVisible } from '@/features/segments/fields'
import { countFilter } from '@/features/segments/service'
import { SEGMENT_TEMPLATES, type TemplateValues } from '@/features/segments/templates'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { NewStaticSegment } from '../new-static-segment'
import { TemplateCards, type TemplateCard } from './template-cards'

export const metadata = { title: 'Nuovo segmento' }

export default async function NewSegmentPage() {
  const ctx = await getAppContext()
  guard(ctx, 'segments', 'edit')
  const m = ctx.account.modules
  const partOn = { orders: m.orders, loyalty: m.loyalty, campaigns: m.campaigns, sales: m.sales }
  const cards = await withUserDb(ctx.userId, async tx => {
    // Starting values that find someone: the most common province, the best selling product.
    const [prov] = (await tx.execute(sql`
      select upper(trim(address->>'province')) as p from ${companies}
      where account_id = ${ctx.account.id} and deleted_at is null and coalesce(trim(address->>'province'), '') <> ''
      group by 1 order by count(*) desc limit 1`)) as unknown as { p: string }[]
    const seesProducts = m.orders && can(ctx.role, 'orders', 'view')
    const products = seesProducts ? (await listProducts(tx, ctx.account.id, { active: 'all', pageSize: 500 })).rows.map(p => ({ id: p.id, name: p.name })) : []
    const top = seesProducts ? ((await bestSellers(tx, ctx.account.id, 365, 1))[0]?.id ?? products[0]?.id ?? '') : ''
    const out: TemplateCard[] = []
    for (const t of SEGMENT_TEMPLATES) {
      if (t.needs && !partOn[t.needs]) continue
      if (!t.definition(t.defaults).conditions.every(c => !('field' in c) || fieldVisible(c.field, ctx.role))) continue
      if (!can(ctx.role, 'contacts', 'view')) continue
      const values: TemplateValues = { ...t.defaults }
      if ('province' in values) values.province = prov?.p ?? ''
      if ('product' in values) values.product = top
      if (t.params.some(p => (p.kind === 'text' || p.kind === 'product') && !values[p.key])) continue
      const n = await countFilter(tx, ctx.account.id, t.objectType, t.definition(values), ctx.role)
      // Only the starting points that find at least one person or company today.
      if (typeof n !== 'number' || n === 0) continue
      const product = products.find(p => p.id === values.product)
      const name = t.key === 'bought_product' && product ? `Hanno comprato ${product.name}` : t.name(values)
      out.push({ key: t.key, title: t.title, description: t.description, params: t.params, values, name, count: n, objectType: t.objectType })
    }
    return { out, products }
  })

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/segmenti', label: 'Tutti i segmenti' }}
        title="Nuovo segmento"
        description="Parti da un gruppo pronto e cambia i numeri, oppure crea un segmento fisso in fondo alla pagina. Per un gruppo su misura usa i filtri sopra gli elenchi."
        help="/guida/segmenti"
      />
      {cards.out.length > 0 ? (
        <TemplateCards cards={cards.out} products={cards.products} />
      ) : (
        <Panel>
          <p className="text-sm text-muted-foreground">
            Per ora nessun gruppo pronto trova qualcuno: arriveranno quando nel CRM ci saranno ordini, campagne o fasi. Intanto puoi creare un segmento
            dai filtri sopra l’elenco dei contatti.
          </p>
        </Panel>
      )}
      <NewStaticSegment />
    </div>
  )
}
