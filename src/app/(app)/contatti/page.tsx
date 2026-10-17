import { ListPage } from '@/components/app-shell/list-page'
import { SelectableList } from '@/components/bulk/selectable-list'
import { ListSearch, Pagination } from '@/components/data-table/list-controls'
import { withUserDb } from '@/db/client'
import { listContacts } from '@/features/contacts/service'
import { listCustomFields } from '@/features/custom-fields/service'
import { listTags, tagsForEntities } from '@/features/tags/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'

export const metadata = { title: 'Contatti' }

const PAGE_SIZE = 50

export default async function ContactsPage({ searchParams }: PageProps<'/contatti'>) {
  const ctx = await getAppContext()
  const params = await searchParams
  const q = typeof params.q === 'string' ? params.q : ''
  const page = Math.max(1, Number(params.pagina) || 1)
  const { rows, total, defs, tagsById, allTags } = await withUserDb(ctx.userId, async tx => {
    const list = await listContacts(tx, ctx.account.id, { q, page, pageSize: PAGE_SIZE })
    return {
      ...list,
      defs: await listCustomFields(tx, ctx.account.id, 'contact'),
      tagsById: await tagsForEntities(tx, ctx.account.id, 'contact', list.rows.map(r => r.id)),
      allTags: await listTags(tx, ctx.account.id),
    }
  })

  return (
    <ListPage
      title="Contatti"
      description="Le persone che comprano da te o con cui lavori."
      newHref="/contatti/nuovo"
      importHref="/importa?tipo=persone"
      canExport={can(ctx.role, 'export')}
      filters={<ListSearch placeholder="Cerca per nome, email o telefono" />}
    >
      <SelectableList
        entityType="contact"
        rows={rows.map(r => ({ ...r, createdAt: r.createdAt.toISOString() }))}
        customDefs={defs}
        tagsById={tagsById}
        allTags={allTags}
        isOwner={ctx.role === 'owner'}
      />
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} />
    </ListPage>
  )
}
