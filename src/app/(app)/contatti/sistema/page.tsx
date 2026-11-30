import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { assistantStateFor } from '@/features/ai/state'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { TidyList } from './tidy-list'

export const metadata = { title: 'Sistema un elenco' }

/** "Sistema un elenco" (plan tappa 9, Task 6): a messy list pasted here becomes contacts for the import preview. */
export default async function TidyPage() {
  const ctx = await getAppContext()
  guard(ctx, 'contacts', 'edit')
  const assistant = await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })
  if (!assistant.show) notFound()
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/contatti', label: 'Tutti i contatti' }}
        title="Sistema un elenco"
        description="Incolla un elenco disordinato, copiato da WhatsApp, da Excel o da un foglio: l’assistente lo trasforma in contatti ordinati. Prima di importarli li controlli."
        help="/guida/assistente"
      />
      <TidyList />
    </div>
  )
}
