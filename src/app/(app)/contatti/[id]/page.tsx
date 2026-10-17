import Link from 'next/link'
import { notFound } from 'next/navigation'
import { MessageCircle } from 'lucide-react'
import { CompanyLinks } from '@/components/contacts/company-links'
import { ContactForm } from '@/components/contacts/contact-form'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { companiesOfContact } from '@/features/companies/service'
import { getContact } from '@/features/contacts/service'
import { listCustomFields } from '@/features/custom-fields/service'
import { listTags, tagsOf } from '@/features/tags/service'
import { TagPicker } from '@/components/tags/tag-picker'
import { getAppContext } from '@/lib/context'
import { formatDate, formatPhone, personName, whatsappHref } from '@/lib/format'

const UUID = /^[0-9a-f-]{36}$/i

export default async function ContactPage({ params }: PageProps<'/contatti/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  const data = await withUserDb(ctx.userId, async tx => {
    const contact = await getContact(tx, ctx.account.id, id)
    if (!contact) return null
    return {
      contact,
      companies: await companiesOfContact(tx, ctx.account.id, id),
      defs: await listCustomFields(tx, ctx.account.id, 'contact'),
      allTags: await listTags(tx, ctx.account.id),
      tags: await tagsOf(tx, ctx.account.id, 'contact', id),
    }
  })
  if (!data) notFound()
  const { contact, companies, defs, allTags, tags } = data

  return (
    <div className="space-y-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/contatti" className="text-sm text-muted-foreground hover:underline">
            ← Contatti
          </Link>
          <h1 className="text-2xl font-semibold">{personName(contact) || contact.email || 'Contatto senza nome'}</h1>
        </div>
        {contact.phone && (
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={whatsappHref(contact.phone)} target="_blank" rel="noreferrer" />}>
            <MessageCircle aria-hidden />
            Scrivi su WhatsApp
          </Button>
        )}
      </header>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ContactForm
          contactId={contact.id}
          customDefs={defs}
          initialCustom={contact.custom}
          initial={{
            firstName: contact.firstName ?? '',
            lastName: contact.lastName ?? '',
            email: contact.email ?? '',
            phone: formatPhone(contact.phone),
            birthDate: formatDate(contact.birthDate),
            street: contact.address.street ?? '',
            city: contact.address.city ?? '',
            zip: contact.address.zip ?? '',
            province: contact.address.province ?? '',
            notes: contact.notes ?? '',
          }}
        />
        <div className="space-y-6">
          <TagPicker entityType="contact" entityId={contact.id} all={allTags} current={tags} />
          <CompanyLinks contactId={contact.id} links={companies} />
        </div>
      </div>
    </div>
  )
}
