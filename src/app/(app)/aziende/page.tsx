import { guard } from '@/lib/guard'
import Link from 'next/link'
import { ListPage } from '@/components/app-shell/list-page'
import { ExportMenu } from '@/components/export-menu'
import { SelectableList } from '@/components/bulk/selectable-list'
import { ListSearch, Pagination } from '@/components/data-table/list-controls'
import { FilterBuilder } from '@/components/filter-builder/filter-builder'
import { loadListPage, PAGE_SIZE } from '@/features/lists/load'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { withUserDb } from '@/db/client'
import { countWithoutVat } from '@/features/companies/service'
import type { FilterGroup } from '@/features/segments/types'

export const metadata = { title: 'Aziende' }

const NO_VAT: FilterGroup = { match: 'all', conditions: [{ field: 'vat_number', op: 'is_empty' }] }

export default async function CompaniesPage({ searchParams }: PageProps<'/aziende'>) {
  const ctx = await getAppContext()
  guard(ctx, 'contacts')
  const data = await loadListPage(ctx, 'company', await searchParams)
  const withoutVat = await withUserDb(ctx.userId, tx => countWithoutVat(tx, ctx.account.id))

  return (
    <ListPage
      help="/guida/contatti"
      title={data.segment ? `Aziende · ${data.segment.name}` : 'Aziende'}
      description="Le aziende clienti, fornitrici o con cui sei in trattativa."
      newHref={can(ctx.role, 'contacts', 'edit') && !data.segment ? '/aziende/nuova' : undefined}
      importHref={can(ctx.role, 'contacts', 'edit') && !data.segment ? '/importa?tipo=aziende' : undefined}
      canExport={can(ctx.role, 'contacts', 'export')}
      exportControl={<ExportMenu object="company" />}
      filters={
        <div className="space-y-2">
          <ListSearch placeholder="Cerca per nome, partita IVA o email" />
          {withoutVat > 0 && (
            <p className="text-sm">
              {withoutVat === 1 ? 'Un’azienda è senza partita IVA.' : `${withoutVat.toLocaleString('it-IT')} aziende sono senza partita IVA.`}{' '}
              <Link href={`/aziende?filtro=${encodeURIComponent(JSON.stringify(NO_VAT))}`} className="underline">
                Mostrale
              </Link>
            </p>
          )}
          {data.segment && (
            <p className="text-sm">
              Stai guardando il segmento <strong>{data.segment.name}</strong>.{' '}
              <Link href="/aziende" className="underline">
                Mostra tutte
              </Link>
            </p>
          )}
          <FilterBuilder
            objectType="company"
            catalog={data.catalog}
            tags={data.allTags}
            segments={data.segments}
            companies={data.companies}
            initial={data.filter}
            error={data.error}
          />
        </div>
      }
    >
      <SelectableList
        entityType="company"
        rows={data.rows.map(r => ({ ...r, createdAt: r.createdAt.toISOString() }))}
        customDefs={data.defs}
        tagsById={data.tagsById}
        allTags={data.allTags}
        staticSegments={data.segments.filter(s => s.kind === 'static')}
        isOwner={can(ctx.role, 'contacts', 'delete')}
      />
      <Pagination page={data.page} pageSize={PAGE_SIZE} total={data.total} />
    </ListPage>
  )
}
