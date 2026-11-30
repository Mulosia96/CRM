import 'server-only'
import { withUserDb } from '@/db/client'
import { listCompanies, type CompanyRow } from '@/features/companies/service'
import { listContacts, type ContactRow } from '@/features/contacts/service'
import { listCustomFields, type CustomFieldRow } from '@/features/custom-fields/service'
import { fieldCatalog, fieldInModules } from '@/features/segments/fields'
import { listProducts } from '@/features/products/service'
import { can } from '@/features/members/permissions'
import { listWhere, parseListParams } from '@/features/segments/list-filter'
import { listSegments } from '@/features/segments/service'
import type { FieldSpec, FilterGroup, ObjectType } from '@/features/segments/types'
import { listTags, tagsForEntities, type Tag } from '@/features/tags/service'
import type { AppContext } from '@/lib/context'

export const PAGE_SIZE = 50

type Choice = { id: string; name: string }

export type ListPageData<Row> = {
  rows: Row[]
  total: number
  page: number
  defs: CustomFieldRow[]
  tagsById: Record<string, Tag[]>
  allTags: Tag[]
  catalog: FieldSpec[]
  segments: (Choice & { kind: 'dynamic' | 'static' })[]
  companies: Choice[]
  products: Choice[]
  filter: FilterGroup | null
  segment: Choice | null
  error?: string
}

/** Everything a contacts/companies list page needs: rows with search, filter and segment applied. */
export async function loadListPage<T extends ObjectType>(
  ctx: AppContext,
  objectType: T,
  params: Record<string, string | string[] | undefined>,
): Promise<ListPageData<T extends 'contact' ? ContactRow : CompanyRow>> {
  const q = typeof params.q === 'string' ? params.q : ''
  const page = Math.max(1, Number(params.pagina) || 1)
  const { filter, segmentId } = parseListParams(params)
  const accountId = ctx.account.id

  return withUserDb(ctx.userId, async tx => {
    const { where, error } = await listWhere(tx, accountId, objectType, filter, segmentId, ctx.role)
    const opts = { q, page, pageSize: PAGE_SIZE, where }
    const list = objectType === 'contact' ? await listContacts(tx, accountId, opts) : await listCompanies(tx, accountId, opts)
    const defs = await listCustomFields(tx, accountId, objectType)
    const segments = await listSegments(tx, accountId, objectType)
    const companyChoices =
      objectType === 'contact' ? (await listCompanies(tx, accountId, { page: 1, pageSize: 200, sort: { column: 'name', dir: 'asc' } })).rows.map(c => ({ id: c.id, name: c.name })) : []
    const segment = segmentId ? (segments.find(s => s.id === segmentId) ?? null) : null
    const catalogHasProducts = objectType === 'contact' && ctx.account.modules.orders && can(ctx.role, 'orders', 'view')
    const productChoices = catalogHasProducts
      ? (await listProducts(tx, accountId, { active: 'all', pageSize: 500 })).rows.map(p => ({ id: p.id, name: p.code ? `${p.name} (${p.code})` : p.name }))
      : []
    return {
      rows: list.rows as (T extends 'contact' ? ContactRow : CompanyRow)[],
      total: list.total,
      page,
      defs,
      tagsById: await tagsForEntities(tx, accountId, objectType, list.rows.map(r => r.id)),
      allTags: await listTags(tx, accountId),
      // Behaviour fields only when that part of the CRM is on (saved filters keep working anyway).
      catalog: fieldCatalog(objectType, defs, ctx.role).filter(f => fieldInModules(f.field, ctx.account.modules)),
      segments: segments.map(s => ({ id: s.id, name: s.name, kind: s.kind })),
      companies: companyChoices,
      products: catalogHasProducts ? productChoices : [],
      filter,
      segment: segment ? { id: segment.id, name: segment.name } : null,
      error,
    }
  })
}
