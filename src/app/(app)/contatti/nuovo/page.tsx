import { ContactForm, EMPTY_CONTACT } from '@/components/contacts/contact-form'
import { withUserDb } from '@/db/client'
import { listCustomFields } from '@/features/custom-fields/service'
import { getAppContext } from '@/lib/context'

export const metadata = { title: 'Nuovo contatto' }

export default async function NewContactPage() {
  const ctx = await getAppContext()
  const defs = await withUserDb(ctx.userId, tx => listCustomFields(tx, ctx.account.id, 'contact'))
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Nuovo contatto</h1>
      <ContactForm initial={EMPTY_CONTACT} customDefs={defs} />
    </div>
  )
}
