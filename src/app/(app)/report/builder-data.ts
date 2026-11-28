import 'server-only'
import type { BuilderProps } from '@/components/reports/report-builder'
import type { Tx } from '@/db/client'
import { listCompanies } from '@/features/companies/service'
import { listCustomFields } from '@/features/custom-fields/service'
import { listMailingLists } from '@/features/mailing-lists/service'
import { can } from '@/features/members/permissions'
import { rolesThatSeeReports } from '@/features/reports/service'
import { accountCatalog } from '@/features/reports/run'
import { fieldAllowed, sourceVisible } from '@/features/reports/spec'
import { fieldCatalog } from '@/features/segments/fields'
import { listSegments } from '@/features/segments/service'
import { listTags } from '@/features/tags/service'
import type { AppContext } from '@/lib/context'

/** What the report builder needs: only the sources, fields and choices the role may see (design 2026-11-02 §4.3). */
export async function builderData(tx: Tx, ctx: AppContext): Promise<Omit<BuilderProps, 'initial'>> {
  const acc = ctx.account.id
  const modules = ctx.account.modules
  const vctx = { role: ctx.role, modules }
  const catalog = (await accountCatalog(tx, acc))
    .filter(s => sourceVisible(s, vctx))
    .map(s => ({ ...s, fields: s.fields.filter(f => fieldAllowed(f, vctx)), ready: s.ready.filter(r => !r.area || can(ctx.role, r.area, 'view')) }))
  const behaviour = (f: { field: string }) => !(f.field.startsWith('orders.') && !modules.orders) && !(f.field.startsWith('loyalty.') && !modules.loyalty)
  const [contactDefs, companyDefs] = await Promise.all([listCustomFields(tx, acc, 'contact'), listCustomFields(tx, acc, 'company')])
  return {
    catalog,
    filterCatalog: {
      contact: fieldCatalog('contact', contactDefs, ctx.role).filter(behaviour),
      company: fieldCatalog('company', companyDefs, ctx.role).filter(behaviour),
    },
    choices: {
      tags: (await listTags(tx, acc)).map(t => ({ id: t.id, name: t.name })),
      companies: (await listCompanies(tx, acc, { page: 1, pageSize: 200, sort: { column: 'name', dir: 'asc' } })).rows.map(c => ({ id: c.id, name: c.name })),
      segments: (await listSegments(tx, acc)).map(s => ({ id: s.id, name: s.name, objectType: s.objectType })),
      lists: modules.campaigns && can(ctx.role, 'lists', 'view') ? (await listMailingLists(tx, acc)).map(l => ({ id: l.id, name: l.name })) : [],
    },
    roles: await rolesThatSeeReports(tx, acc),
    canEdit: can(ctx.role, 'reports', 'edit'),
    canDelete: can(ctx.role, 'reports', 'delete'),
    canMakeSegment: can(ctx.role, 'segments', 'edit'),
    canExport: can(ctx.role, 'reports', 'export'),
  }
}
