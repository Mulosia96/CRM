import { ListPage } from '@/components/app-shell/list-page'
import { ContactsTable } from '@/components/contacts/contacts-table'
import { ListSearch, Pagination } from '@/components/data-table/list-controls'
import { withUserDb } from '@/db/client'
import { listContacts } from '@/features/contacts/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'

export const metadata = { title: 'Contatti' }

const PAGE_SIZE = 50

export default async function ContactsPage({ searchParams }: PageProps<'/contatti'>) {
  const ctx = await getAppContext()
  const params = await searchParams
  const q = typeof params.q === 'string' ? params.q : ''
  const page = Math.max(1, Number(params.pagina) || 1)
  const { rows, total } = await withUserDb(ctx.userId, tx => listContacts(tx, ctx.account.id, { q, page, pageSize: PAGE_SIZE }))

  return (
    <ListPage
      title="Contatti"
      description="Le persone che comprano da te o con cui lavori."
      newHref="/contatti/nuovo"
      importHref="/importa?tipo=persone"
      canExport={can(ctx.role, 'export')}
      filters={<ListSearch placeholder="Cerca per nome, email o telefono" />}
    >
      <ContactsTable rows={rows.map(r => ({ ...r, createdAt: r.createdAt.toISOString() }))} />
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} />
    </ListPage>
  )
}
