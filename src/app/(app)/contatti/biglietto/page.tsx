import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { assistantStateFor } from '@/features/ai/state'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { CardReader } from './card-reader'

export const metadata = { title: 'Leggi un biglietto da visita' }

/** Business card (plan tappa 9, Task 6): a photo becomes a contact, checked by the user before saving. */
export default async function CardPage() {
  const ctx = await getAppContext()
  guard(ctx, 'contacts', 'edit')
  const assistant = await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })
  if (!assistant.show) notFound()
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/contatti', label: 'Tutti i contatti' }}
        title="Leggi un biglietto da visita"
        description="Fotografa un biglietto da visita: l’assistente legge i dati e tu li controlli prima di salvare. La foto non viene conservata."
        help="/guida/assistente"
      />
      <CardReader />
    </div>
  )
}
