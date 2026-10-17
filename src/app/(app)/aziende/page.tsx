import { ListPage } from '@/components/app-shell/list-page'
import { SelectableList } from '@/components/bulk/selectable-list'
import { ListSearch, Pagination } from '@/components/data-table/list-controls'
import { withUserDb } from '@/db/client'
import { listCompanies } from '@/features/companies/service'
import { listCustomFields } from '@/features/custom-fields/service'
import { listTags, tagsForEntities } from '@/features/tags/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'

export const metadata = { title: 'Aziende' }

const PAGE_SIZE = 50

export default async function CompaniesPage({ searchParams }: PageProps<'/aziende'>) {
  const ctx = await getAppContext()
  const params = await searchParams
  const q = typeof params.q === 'string' ? params.q : ''
  const page = Math.max(1, Number(params.pagina) || 1)
  const { rows, total, defs, tagsById, allTags } = await withUserDb(ctx.userId, async tx => {
    const list = await listCompanies(tx, ctx.account.id, { q, page, pageSize: PAGE_SIZE })
    return {
      ...list,
      defs: await listCustomFields(tx, ctx.account.id, 'company'),
      tagsById: await tagsForEntities(tx, ctx.account.id, 'company', list.rows.map(r => r.id)),
      allTags: await listTags(tx, ctx.account.id),
    }
  })

  return (
    <ListPage
      title="Aziende"
      description="Le aziende clienti, fornitrici o con cui sei in trattativa."
      newHref="/aziende/nuova"
      importHref="/importa?tipo=aziende"
      canExport={can(ctx.role, 'export')}
      filters={<ListSearch placeholder="Cerca per nome, partita IVA o email" />}
    >
      <SelectableList
        entityType="company"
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
