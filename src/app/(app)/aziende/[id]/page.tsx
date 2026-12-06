import { can } from '@/features/members/permissions'
import { guard } from '@/lib/guard'
import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { notFound } from 'next/navigation'
import { CompanyForm } from '@/components/companies/company-form'
import { DeleteRecordButton } from '@/components/bulk/delete-record-button'
import { RecordLayout } from '@/components/record-layout'
import { TagPicker } from '@/components/tags/tag-picker'
import { Timeline } from '@/components/timeline/timeline'
import { Badge } from '@/components/ui/badge'
import { withUserDb } from '@/db/client'
import { LinkedTo } from '@/components/links/linked-to'
import { linksOf } from '@/features/links/service'
import { getCompany, peopleOfCompany } from '@/features/companies/service'
import { CompanyPriceList } from '@/components/products/company-price-list'
import { hasProductPricing } from '@/features/billing/limits'
import { listPriceLists } from '@/features/products/service'
import { listCustomFields } from '@/features/custom-fields/service'
import { listOrders } from '@/features/orders/service'
import { OrdersBox } from '@/components/orders/orders-box'
import { DealsBox } from '@/components/sales/deals-box'
import { ContractsBox } from '@/components/contracts/contracts-box'
import { CompanySiteBox } from '@/components/seo/company-site-box'
import { siteOfCompanyFor } from '@/features/seo/service'
import { RecordReminders } from '@/components/sales/record-reminders'
import { RecordTasks } from '@/components/tasks/record-tasks'
import { dealsOf } from '@/features/sales/deals'
import { contractsOf } from '@/features/contracts/service'
import { listTags, tagsOf } from '@/features/tags/service'
import { hiddenKinds, listTimeline } from '@/features/timeline/service'
import { getAppContext } from '@/lib/context'
import { formatPhone, personName } from '@/lib/format'

const UUID = /^[0-9a-f-]{36}$/i

export default async function CompanyPage({ params }: PageProps<'/aziende/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'contacts')
  const pricing = ctx.account.modules.sales && can(ctx.role, 'products', 'view') && (await hasProductPricing(ctx.account.id))
  const data = await withUserDb(ctx.userId, async tx => {
    const company = await getCompany(tx, ctx.account.id, id)
    if (!company) return null
    return {
      company,
      linked: await linksOf(tx, { accountId: ctx.account.id, role: ctx.role, modules: ctx.account.modules }, 'company', id),
      people: await peopleOfCompany(tx, ctx.account.id, id),
      defs: await listCustomFields(tx, ctx.account.id, 'company'),
      allTags: await listTags(tx, ctx.account.id),
      tags: await tagsOf(tx, ctx.account.id, 'company', id),
      timeline: await listTimeline(tx, ctx.account.id, 'company', id, undefined, hiddenKinds(ctx.role)),
      deals: ctx.account.modules.sales && can(ctx.role, 'sales', 'view') ? await dealsOf(tx, ctx.account.id, { companyId: id }) : null,
      contracts: ctx.account.modules.contracts && can(ctx.role, 'sales', 'view') ? await contractsOf(tx, ctx.account.id, { companyId: id }) : null,
      orders:
        ctx.account.modules.orders && can(ctx.role, 'orders', 'view') ? await listOrders(tx, ctx.account.id, { companyId: id, page: 1, pageSize: 5 }) : null,
      priceLists: pricing ? await listPriceLists(tx, ctx.account.id) : [],
    }
  })
  if (!data) notFound()
  const seo = can(ctx.role, 'seo', 'view')
  const site = seo ? await siteOfCompanyFor({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }, id) : null
  const { company, people, defs, allTags, tags, timeline, orders } = data

  const readOnly = !can(ctx.role, 'contacts', 'edit')
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/aziende', label: 'Tutte le aziende' }}
        title={company.name}
        actions={readOnly ? undefined : <DeleteRecordButton type="company" id={company.id} listHref="/aziende" />}
      />
      {!company.vatNumber && (
        <p role="status" className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
          <strong>Manca la partita IVA.</strong> Serve per ogni azienda: scrivila qui sotto e salva.
        </p>
      )}
      <RecordLayout
        data={
          <CompanyForm
            readOnly={readOnly}
            companyId={company.id}
            customDefs={defs}
            initialCustom={company.custom}
            initial={{
              name: company.name,
              vatNumber: company.vatNumber ?? '',
              vatCountry: company.vatCountry,
              taxCode: company.taxCode ?? '',
              email: company.email ?? '',
              phone: formatPhone(company.phone),
              website: company.website ?? '',
              industry: company.industry ?? '',
              annualRevenue:
                company.annualRevenueCents === null ? '' : (company.annualRevenueCents / 100).toLocaleString('it-IT', { maximumFractionDigits: 2 }),
              street: company.address.street ?? '',
              city: company.address.city ?? '',
              zip: company.address.zip ?? '',
              province: company.address.province ?? '',
              notes: company.notes ?? '',
              stage: company.stage,
            }}
          />
        }
        timeline={
          <Timeline
            entityType="company"
            entityId={company.id}
            initial={timeline.items.map(i => ({ ...i, occurredAt: i.occurredAt.toISOString() }))}
            initialCursor={timeline.nextCursor}
            currentUserId={ctx.userId}
            isOwner={ctx.role.owner}
            canWrite={!readOnly}
          />
        }
        links={
          <div className="space-y-6">
            {orders && <OrdersBox orders={orders.rows} total={orders.total} />}
            {data.deals && <DealsBox deals={data.deals} newHref={can(ctx.role, 'sales', 'edit') ? `/trattative/nuova?azienda=${company.id}` : undefined} />}
            {data.contracts && (
              <ContractsBox contracts={data.contracts} newHref={can(ctx.role, 'sales', 'edit') ? `/contratti/nuovo?azienda=${company.id}` : undefined} />
            )}
            {seo && <CompanySiteBox companyId={company.id} website={company.website} site={site} canEdit={can(ctx.role, 'seo', 'edit')} />}
            <RecordReminders ctx={ctx} link={{ companyId: company.id }} />
            <RecordTasks ctx={ctx} link={{ companyId: company.id }} />
            {data.priceLists.length > 0 && (
              <CompanyPriceList companyId={company.id} current={company.priceListId} lists={data.priceLists} readOnly={readOnly} />
            )}
            <LinkedTo groups={data.linked} empty={null} />
            <TagPicker entityType="company" entityId={company.id} all={allTags} current={tags} readOnly={readOnly} />
            <section className="space-y-3">
              <h2 className="font-medium">Persone</h2>
              {people.length === 0 && <p className="text-sm text-muted-foreground">Nessuna persona collegata. Collegale dalla scheda del contatto.</p>}
              <ul className="space-y-2">
                {people.map(p => (
                  <li key={p.contactId} className="rounded-md border p-2">
                    <Link href={`/contatti/${p.contactId}`} className="font-medium hover:underline">
                      {personName(p) || 'Senza nome'}
                    </Link>
                    {p.role && <span className="text-sm text-muted-foreground"> · {p.role}</span>}{' '}
                    {p.isPrimary && <Badge variant="secondary">Azienda principale</Badge>}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        }
      />
    </div>
  )
}
