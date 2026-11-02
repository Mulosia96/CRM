import { guard } from '@/lib/guard'
import { NewContactForm } from '@/components/contacts/new-contact-form'
import { withUserDb } from '@/db/client'
import { listCustomFields } from '@/features/custom-fields/service'
import { getAppContext } from '@/lib/context'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Nuovo contatto' }

export default async function NewContactPage() {
  const ctx = await getAppContext()
  guard(ctx, 'contacts', 'edit')
  const defs = await withUserDb(ctx.userId, tx => listCustomFields(tx, ctx.account.id, 'contact'))
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/contatti', label: 'Tutti i contatti' }} title="Nuovo contatto" />
      <NewContactForm customDefs={defs} />
    </div>
  )
}
