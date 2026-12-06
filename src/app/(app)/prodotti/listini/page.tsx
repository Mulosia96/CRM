import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { PriceListsManager } from '@/components/products/price-lists'
import { withUserDb } from '@/db/client'
import { hasProductPricing } from '@/features/billing/limits'
import { can } from '@/features/members/permissions'
import { listPriceLists } from '@/features/products/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Listini' }

export default async function PriceListsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'products', 'edit')
  const pricing = await hasProductPricing(ctx.account.id)
  const lists = pricing ? await withUserDb(ctx.userId, tx => listPriceLists(tx, ctx.account.id)) : []
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/prodotti', label: 'Prodotti' }}
        title="Listini"
        description="Prezzi diversi per gruppi di clienti, per esempio rivenditori o grandi clienti."
        help="/guida/prodotti#listini"
      />
      {pricing ? (
        <Panel>
          <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Crea il listino qui.</li>
            <li>Scrivi i suoi prezzi nella pagina di ogni prodotto: dove manca, vale il prezzo normale.</li>
            <li>Scegli il listino nella pagina dell’azienda: i suoi preventivi useranno quei prezzi.</li>
          </ol>
          <PriceListsManager lists={lists} canDelete={can(ctx.role, 'products', 'delete')} />
        </Panel>
      ) : (
        <Panel>
          <p className="text-sm">
            I listini sono compresi nel piano Pro.{' '}
            <Link href="/impostazioni/abbonamento" className="text-primary underline-offset-4 hover:underline">
              Vedi i piani
            </Link>
          </p>
        </Panel>
      )}
    </div>
  )
}
