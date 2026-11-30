import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { assistantStateFor } from '@/features/ai/state'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { DuplicateFinder } from './duplicate-finder'

export const metadata = { title: 'Trova i doppioni' }

/** Duplicates (plan tappa 9, Task 6): the CRM finds possible duplicates, the AI says which are the same person. */
export default async function DuplicatesPage() {
  const ctx = await getAppContext()
  guard(ctx, 'contacts', 'edit')
  const assistant = await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })
  if (!assistant.show) notFound()
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/contatti', label: 'Tutti i contatti' }}
        title="Trova i doppioni"
        description="Il CRM cerca i contatti con la stessa email, lo stesso telefono o lo stesso nome; l’assistente ti dice quali sembrano la stessa persona e perché. Unisci un gruppo alla volta: puoi sempre annullare dal cestino."
        help="/guida/assistente"
      />
      <DuplicateFinder />
    </div>
  )
}
