import { guardAny } from '@/lib/guard'
import Link from 'next/link'
import { withUserDb } from '@/db/client'
import { getContact } from '@/features/contacts/service'
import { getAppContext } from '@/lib/context'
import { personName } from '@/lib/format'
import { OrderForm } from './order-form'

export const metadata = { title: 'Nuovo ordine' }

const UUID = /^[0-9a-f-]{36}$/i

export default async function NewOrderPage({ searchParams }: PageProps<'/ordini/nuovo'>) {
  const ctx = await getAppContext()
  guardAny(ctx, ['orders', 'edit'], ['loyalty_desk', 'edit'])
  const { contatto } = await searchParams
  const contact = typeof contatto === 'string' && UUID.test(contatto) ? await withUserDb(ctx.userId, tx => getContact(tx, ctx.account.id, contatto)) : null
  return (
    <div className="space-y-4 p-4">
      <div>
        <Link href="/ordini" className="text-sm text-muted-foreground hover:underline">
          ← Ordini
        </Link>
        <h1 className="text-2xl font-semibold">Nuovo ordine</h1>
      </div>
      <OrderForm initialCustomer={contact ? { id: contact.id, label: personName(contact) || contact.email || contact.phone || 'Cliente' } : null} />
    </div>
  )
}
