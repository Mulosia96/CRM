import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CompanyForm } from '@/components/companies/company-form'
import { Badge } from '@/components/ui/badge'
import { withUserDb } from '@/db/client'
import { getCompany, peopleOfCompany } from '@/features/companies/service'
import { listCustomFields } from '@/features/custom-fields/service'
import { listTags, tagsOf } from '@/features/tags/service'
import { TagPicker } from '@/components/tags/tag-picker'
import { getAppContext } from '@/lib/context'
import { formatPhone, personName } from '@/lib/format'

const UUID = /^[0-9a-f-]{36}$/i

export default async function CompanyPage({ params }: PageProps<'/aziende/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  const data = await withUserDb(ctx.userId, async tx => {
    const company = await getCompany(tx, ctx.account.id, id)
    if (!company) return null
    return {
      company,
      people: await peopleOfCompany(tx, ctx.account.id, id),
      defs: await listCustomFields(tx, ctx.account.id, 'company'),
      allTags: await listTags(tx, ctx.account.id),
      tags: await tagsOf(tx, ctx.account.id, 'company', id),
    }
  })
  if (!data) notFound()
  const { company, people, defs, allTags, tags } = data

  return (
    <div className="space-y-4 p-4">
      <header>
        <Link href="/aziende" className="text-sm text-muted-foreground hover:underline">
          ← Aziende
        </Link>
        <h1 className="text-2xl font-semibold">{company.name}</h1>
      </header>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <CompanyForm
          companyId={company.id}
          customDefs={defs}
          initialCustom={company.custom}
          initial={{
            name: company.name,
            vatNumber: company.vatNumber ?? '',
            taxCode: company.taxCode ?? '',
            email: company.email ?? '',
            phone: formatPhone(company.phone),
            website: company.website ?? '',
            industry: company.industry ?? '',
            street: company.address.street ?? '',
            city: company.address.city ?? '',
            zip: company.address.zip ?? '',
            province: company.address.province ?? '',
            notes: company.notes ?? '',
          }}
        />
        <section className="space-y-3">
          <TagPicker entityType="company" entityId={company.id} all={allTags} current={tags} />
          <h2 className="font-medium">Persone</h2>
          {people.length === 0 && (
            <p className="text-sm text-muted-foreground">Nessuna persona collegata. Collegale dalla scheda del contatto.</p>
          )}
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
          {company.phone && <p className="text-sm text-muted-foreground">Telefono: {formatPhone(company.phone)}</p>}
        </section>
      </div>
    </div>
  )
}
