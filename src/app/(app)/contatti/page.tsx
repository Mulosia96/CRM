import { guard } from '@/lib/guard'
import Link from 'next/link'
import { FileText, Milestone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ListPage } from '@/components/app-shell/list-page'
import { ExportMenu } from '@/components/export-menu'
import { SelectableList } from '@/components/bulk/selectable-list'
import { ListSearch, Pagination } from '@/components/data-table/list-controls'
import { FilterBuilder } from '@/components/filter-builder/filter-builder'
import { loadListPage, PAGE_SIZE } from '@/features/lists/load'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { withUserDb } from '@/db/client'
import { listMailingLists } from '@/features/mailing-lists/service'
import { assistantStateFor } from '@/features/ai/state'

export const metadata = { title: 'Contatti' }

export default async function ContactsPage({ searchParams }: PageProps<'/contatti'>) {
  const ctx = await getAppContext()
  guard(ctx, 'contacts')
  const data = await loadListPage(ctx, 'contact', await searchParams)
  const mailingLists =
    ctx.account.modules.campaigns && can(ctx.role, 'lists', 'edit')
      ? (await withUserDb(ctx.userId, tx => listMailingLists(tx, ctx.account.id))).map(l => ({ id: l.id, name: l.name }))
      : []

  return (
    <ListPage
      help="/guida/contatti"
      title={data.segment ? `Contatti · ${data.segment.name}` : 'Contatti'}
      description="Le persone che comprano da te o con cui lavori."
      newHref={can(ctx.role, 'contacts', 'edit') && !data.segment ? '/contatti/nuovo' : undefined}
      importHref={can(ctx.role, 'contacts', 'edit') && !data.segment ? '/importa?tipo=persone' : undefined}
      canExport={can(ctx.role, 'contacts', 'export')}
      exportControl={<ExportMenu object="contact" />}
      extraActions={
        <>
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/contatti/fasi" />}>
            <Milestone aria-hidden />
            Fasi
          </Button>
          {can(ctx.role, 'sites', 'view') && (
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/contatti/moduli" />}>
              <FileText aria-hidden />
              Moduli per il sito
            </Button>
          )}
        </>
      }
      filters={
        <div className="space-y-2">
          <ListSearch placeholder="Cerca per nome, email o telefono" />
          {data.segment && (
            <p className="text-sm">
              Stai guardando il segmento <strong>{data.segment.name}</strong>.{' '}
              <Link href="/contatti" className="underline">
                Mostra tutti
              </Link>
            </p>
          )}
          <FilterBuilder
            objectType="contact"
            catalog={data.catalog}
            tags={data.allTags}
            segments={data.segments}
            companies={data.companies}
            products={data.products}
            initial={data.filter}
            error={data.error}
          />
        </div>
      }
    >
      <SelectableList
        entityType="contact"
        rows={data.rows.map(r => ({ ...r, createdAt: r.createdAt.toISOString() }))}
        customDefs={data.defs}
        tagsById={data.tagsById}
        allTags={data.allTags}
        staticSegments={data.segments.filter(s => s.kind === 'static')}
        isOwner={can(ctx.role, 'contacts', 'delete')}
        mailingLists={mailingLists}
        ai={(await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })).show && can(ctx.role, 'contacts', 'edit')}
      />
      <Pagination page={data.page} pageSize={PAGE_SIZE} total={data.total} />
    </ListPage>
  )
}
