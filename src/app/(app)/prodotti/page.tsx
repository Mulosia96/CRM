import Link from 'next/link'
import { Download, Tags } from 'lucide-react'
import { ListPage } from '@/components/app-shell/list-page'
import { Pagination } from '@/components/data-table/list-controls'
import { EmptyState } from '@/components/layout/empty-state'
import { Panel } from '@/components/layout/panel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { hasProductPricing } from '@/features/billing/limits'
import { can } from '@/features/members/permissions'
import { bestSellers, listCategories, listProducts, productImageUrl } from '@/features/products/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { formatEuro } from '@/lib/money'

export const metadata = { title: 'Prodotti' }

const PAGE_SIZE = 50
/** A file download, not a page: a plain link. */
const EXPORT_HREF = '/prodotti/excel'
const selectClass = 'h-9 rounded-lg border border-input bg-card px-2 text-sm'

export default async function ProductsPage({ searchParams }: PageProps<'/prodotti'>) {
  const ctx = await getAppContext()
  guard(ctx, 'products')
  const sp = await searchParams
  const q = typeof sp.cerca === 'string' ? sp.cerca : ''
  const category = typeof sp.categoria === 'string' ? sp.categoria : ''
  const active = sp.stato === 'no' ? 'no' : sp.stato === 'tutti' ? 'all' : 'yes'
  const page = Math.max(1, Number(sp.pagina) || 1)
  const seesOrders = can(ctx.role, 'orders', 'view')
  const [data, categories, best, pricing] = await withUserDb(ctx.userId, tx =>
    Promise.all([
      listProducts(tx, ctx.account.id, { q, category: category || undefined, active, page, pageSize: PAGE_SIZE }),
      listCategories(tx, ctx.account.id),
      seesOrders ? bestSellers(tx, ctx.account.id) : Promise.resolve([]),
      hasProductPricing(ctx.account.id),
    ]),
  )
  const filtered = Boolean(q || category || active !== 'yes')
  const canEdit = can(ctx.role, 'products', 'edit')

  return (
    <ListPage
      title="Prodotti"
      description="Quello che vendi, con prezzo e IVA: lo scegli nei preventivi e negli ordini."
      help="/guida/prodotti"
      newHref={canEdit ? '/prodotti/nuovo' : undefined}
      importHref={canEdit ? '/prodotti/importa' : undefined}
      canExport={can(ctx.role, 'products', 'export')}
      exportControl={
        <Button size="sm" variant="outline" nativeButton={false} render={<a href={EXPORT_HREF} download />}>
          <Download aria-hidden />
          Esporta
        </Button>
      }
      extraActions={
        pricing && canEdit ? (
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/prodotti/listini" />}>
            <Tags aria-hidden />
            Listini
          </Button>
        ) : undefined
      }
      filters={
        <form className="flex flex-wrap items-end gap-2" method="get" role="search" aria-label="Filtra i prodotti">
          <label className="space-y-1 text-sm">
            <span className="block text-muted-foreground">Cerca</span>
            <input name="cerca" defaultValue={q} placeholder="Nome o codice" className={`${selectClass} w-56`} />
          </label>
          {categories.length > 0 && (
            <label className="space-y-1 text-sm">
              <span className="block text-muted-foreground">Categoria</span>
              <select name="categoria" defaultValue={category} className={selectClass}>
                <option value="">Tutte</option>
                {categories.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="space-y-1 text-sm">
            <span className="block text-muted-foreground">Stato</span>
            <select name="stato" defaultValue={active === 'yes' ? '' : active === 'no' ? 'no' : 'tutti'} className={selectClass}>
              <option value="">Attivi</option>
              <option value="no">Non attivi</option>
              <option value="tutti">Tutti</option>
            </select>
          </label>
          <Button type="submit" variant="outline" size="sm">
            Mostra
          </Button>
        </form>
      }
    >
      {best.length > 0 && !filtered && (
        <Panel title="I più venduti negli ultimi 90 giorni">
          <ol className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-5">
            {best.map((b, i) => (
              <li key={b.id} className="rounded-lg border p-2">
                <Link href={`/prodotti/${b.id}`} className="font-medium hover:underline">
                  {i + 1}. {b.name}
                </Link>
                <span className="block text-muted-foreground">
                  {b.sold.toLocaleString('it-IT')} venduti · {formatEuro(Number(b.revenueCents))}
                </span>
              </li>
            ))}
          </ol>
        </Panel>
      )}
      <div className="overflow-hidden rounded-xl border bg-card">
        {data.rows.length === 0 ? (
          filtered ? (
            <EmptyState title="Nessun prodotto con questi filtri" text="Prova a cercare un’altra parola o a mostrare anche i prodotti non attivi." />
          ) : (
            <EmptyState
              title="Ancora nessun prodotto"
              text="Aggiungi quello che vendi, uno per volta o da un file Excel: poi lo scegli nei preventivi e negli ordini con il prezzo già scritto."
              action={
                canEdit && (
                  <>
                    <Button size="sm" nativeButton={false} render={<Link href="/prodotti/nuovo" />}>
                      Nuovo prodotto
                    </Button>
                    <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/prodotti/importa" />}>
                      Importa da Excel
                    </Button>
                  </>
                )
              }
            />
          )
        ) : (
          <ul className="divide-y">
            {data.rows.map(p => {
              const img = productImageUrl(p.imagePath)
              return (
                <li key={p.id}>
                  <Link href={`/prodotti/${p.id}`} className="flex items-center gap-3 p-3 hover:bg-muted/50">
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element -- photo stored in Supabase Storage
                      <img src={img} alt="" className="size-10 shrink-0 rounded-md border object-cover" />
                    ) : (
                      <span className="size-10 shrink-0 rounded-md border bg-muted" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.name}</span>
                      <span className="block truncate text-sm text-muted-foreground">
                        {[p.code, p.category].filter(Boolean).join(' · ') || 'Senza codice né categoria'}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {!p.active && <Badge variant="secondary">Non attivo</Badge>}
                      <span className="font-medium tabular-nums">
                        {formatEuro(p.unitPriceCents)}
                        {p.unit && <span className="font-normal text-muted-foreground"> / {p.unit}</span>}
                      </span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} />
    </ListPage>
  )
}
