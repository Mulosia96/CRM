import { PageHeader } from '@/components/layout/page-header'
import { NewQuoteForm } from '@/components/sales/new-quote-form'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'

export const metadata = { title: 'Nuovo preventivo' }

export default async function NewQuotePage() {
  const ctx = await getAppContext()
  guard(ctx, 'sales', 'edit')
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/trattative/preventivi', label: 'Preventivi' }}
        title="Nuovo preventivo"
        description="Per chi è? Se il preventivo fa parte di una trattativa, crealo dalla sua pagina: resta collegato."
      />
      <NewQuoteForm />
    </div>
  )
}
