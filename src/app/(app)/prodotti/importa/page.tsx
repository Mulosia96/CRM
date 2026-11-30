import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { ProductImportForm } from '@/components/products/import-form'
import { hasProductPricing } from '@/features/billing/limits'
import { PRODUCT_COLUMNS } from '@/features/products/sheet'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Importa prodotti' }

export default async function ImportProductsPage() {
  const ctx = await getAppContext()
  guard(ctx, 'products', 'edit')
  const pricing = await hasProductPricing(ctx.account.id)
  const columns = PRODUCT_COLUMNS.filter(c => pricing || c !== 'Costo')
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/prodotti', label: 'Prodotti' }} title="Importa prodotti" description="Da un file Excel o CSV, per esempio il listino del tuo fornitore o del gestionale." />
      <Panel title="Come deve essere il file">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>
            La prima riga ha i nomi delle colonne. Servono almeno <strong>Nome</strong> e <strong>Prezzo</strong> (IVA esclusa).
          </li>
          <li>Le altre colonne che il CRM riconosce: {columns.filter(c => c !== 'Nome' && c !== 'Prezzo').join(', ')}.</li>
          <li>IVA: 22, 10, 5, 4 o 0; se manca vale 22. Con IVA 0 scrivi la dicitura dell’esenzione.</li>
          <li>
            Una riga con il <strong>codice</strong> di un prodotto che c’è già lo aggiorna; senza codice, aggiorna il prodotto con lo stesso nome. Le altre righe
            creano prodotti nuovi.
          </li>
          <li>Il modo più semplice: esporta i prodotti, cambia il file e importalo di nuovo.</li>
        </ul>
      </Panel>
      <Panel title="Carica il file">
        <ProductImportForm />
      </Panel>
    </div>
  )
}
