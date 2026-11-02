import { guardAny } from '@/lib/guard'
import { withUserDb } from '@/db/client'
import { getContact } from '@/features/contacts/service'
import { getAppContext } from '@/lib/context'
import { personName } from '@/lib/format'
import { OrderForm } from './order-form'
import { PageHeader } from '@/components/layout/page-header'

export const metadata = { title: 'Nuovo ordine' }

const UUID = /^[0-9a-f-]{36}$/i

export default async function NewOrderPage({ searchParams }: PageProps<'/ordini/nuovo'>) {
  const ctx = await getAppContext()
  guardAny(ctx, ['orders', 'edit'], ['loyalty_desk', 'edit'])
  const { contatto } = await searchParams
  const contact = typeof contatto === 'string' && UUID.test(contatto) ? await withUserDb(ctx.userId, tx => getContact(tx, ctx.account.id, contatto)) : null
  return (
    <div className="space-y-4 p-4">
      <PageHeader back={{ href: '/ordini', label: 'Tutti gli ordini' }} title="Nuovo ordine" />
      <OrderForm initialCustomer={contact ? { id: contact.id, label: personName(contact) || contact.email || contact.phone || 'Cliente' } : null} />
    </div>
  )
}
