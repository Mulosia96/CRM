import { guard } from '@/lib/guard'
import { can } from '@/features/members/permissions'
import { PageHeader } from '@/components/layout/page-header'
import { notFound } from 'next/navigation'
import { MessageCircle } from 'lucide-react'
import { AutomationsBox } from '@/components/automations/automations-box'
import { currentServiceCtx } from '@/lib/service-ctx'
import { enrollmentsOfContact } from '@/features/automations/activate'
import { manualAutomations } from '@/features/automations/manual'
import { WriteEmailDialog } from '@/components/contacts/write-email-dialog'
import { CompanyLinks } from '@/components/contacts/company-links'
import { ContactForm } from '@/components/contacts/contact-form'
import { DeleteRecordButton } from '@/components/bulk/delete-record-button'
import { MergePicker } from '@/components/contacts/merge-picker'
import { ConsentsCard } from '@/components/consents-card'
import { currentConsents } from '@/features/gdpr/consents'
import { LoyaltyBox } from '@/components/loyalty/loyalty-box'
import { OrdersBox } from '@/components/orders/orders-box'
import { RecordLayout } from '@/components/record-layout'
import { TagPicker } from '@/components/tags/tag-picker'
import { Timeline } from '@/components/timeline/timeline'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { LinkedTo } from '@/components/links/linked-to'
import { linksOf } from '@/features/links/service'
import { companiesOfContact } from '@/features/companies/service'
import { getContact } from '@/features/contacts/service'
import { listCustomFields } from '@/features/custom-fields/service'
import { movementLabel } from '@/features/loyalty/desk'
import { cardStatus, ledgerOf } from '@/features/loyalty/service'
import { listOrders } from '@/features/orders/service'
import { listTags, tagsOf } from '@/features/tags/service'
import { hiddenKinds, listTimeline } from '@/features/timeline/service'
import { getAppContext } from '@/lib/context'
import { assistantStateFor } from '@/features/ai/state'
import { formatDate, formatPhone, personName, whatsappHref } from '@/lib/format'
import { ListsBox } from '@/components/mailing-lists/lists-box'
import { listsOfContact } from '@/features/mailing-lists/service'
import { EventsBox } from '@/components/events/events-box'
import { DealsBox } from '@/components/sales/deals-box'
import { ContractsBox } from '@/components/contracts/contracts-box'
import { RecordReminders } from '@/components/sales/record-reminders'
import { RecordTasks } from '@/components/tasks/record-tasks'
import { dealsOf } from '@/features/sales/deals'
import { contractsOf } from '@/features/contracts/service'
import { eventsOfContact } from '@/features/events/service'
import { ReferralCodeBox } from '@/components/growth/growth-controls'
import { referralCodeOf } from '@/features/growth/service'

const UUID = /^[0-9a-f-]{36}$/i

export default async function ContactPage({ params }: PageProps<'/contatti/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  const assistant = await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })
  guard(ctx, 'contacts')
  const data = await withUserDb(ctx.userId, async tx => {
    const contact = await getContact(tx, ctx.account.id, id)
    if (!contact) return null
    return {
      contact,
      linked: await linksOf(tx, { accountId: ctx.account.id, role: ctx.role, modules: ctx.account.modules }, 'contact', id),
      companies: await companiesOfContact(tx, ctx.account.id, id),
      defs: await listCustomFields(tx, ctx.account.id, 'contact'),
      allTags: await listTags(tx, ctx.account.id),
      tags: await tagsOf(tx, ctx.account.id, 'contact', id),
      timeline: await listTimeline(tx, ctx.account.id, 'contact', id, undefined, hiddenKinds(ctx.role)),
      consents: await currentConsents(tx, ctx.account.id, id),
      loyalty:
        ctx.account.modules.loyalty && can(ctx.role, 'loyalty_desk', 'view')
          ? { status: await cardStatus(tx, ctx.account.id, id), history: await ledgerOf(tx, ctx.account.id, id, 10) }
          : null,
      deals: ctx.account.modules.sales && can(ctx.role, 'sales', 'view') ? await dealsOf(tx, ctx.account.id, { contactId: id }) : null,
      contracts: ctx.account.modules.contracts && can(ctx.role, 'sales', 'view') ? await contractsOf(tx, ctx.account.id, { contactId: id }) : null,
      mailingLists: ctx.account.modules.campaigns && can(ctx.role, 'lists', 'view') ? await listsOfContact(tx, ctx.account.id, id) : null,
      automations: ctx.account.modules.campaigns && can(ctx.role, 'automations', 'view') ? await enrollmentsOfContact(tx, ctx.account.id, id) : null,
      referralCode: ctx.account.modules.growth ? await referralCodeOf(tx, ctx.account.id, id) : undefined,
      events: ctx.account.modules.events && can(ctx.role, 'campaigns', 'view') ? await eventsOfContact(tx, ctx.account.id, id) : null,
      orders:
        ctx.account.modules.orders && can(ctx.role, 'orders', 'view') ? await listOrders(tx, ctx.account.id, { contactId: id, page: 1, pageSize: 5 }) : null,
    }
  })
  if (!data) notFound()
  const { contact, companies, defs, allTags, tags, timeline, consents, loyalty, orders, mailingLists, automations, events } = data
  // Roles that can only look see the same page without anything that changes the person.
  const readOnly = !can(ctx.role, 'contacts', 'edit')

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      <PageHeader
        back={{ href: '/contatti', label: 'Tutti i contatti' }}
        title={personName(contact) || contact.email || 'Contatto senza nome'}
        actions={
          <>
            {contact.phone && (
              <Button variant="outline" size="sm" nativeButton={false} render={<a href={whatsappHref(contact.phone)} target="_blank" rel="noreferrer" />}>
                <MessageCircle aria-hidden />
                Scrivi su WhatsApp
              </Button>
            )}
            {!readOnly && contact.email && <WriteEmailDialog contactId={contact.id} email={contact.email} ai={assistant.show} />}
            {!readOnly && <DeleteRecordButton type="contact" id={contact.id} listHref="/contatti" />}
          </>
        }
      />
      <RecordLayout
        data={
          <ContactForm
            readOnly={readOnly}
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
              stage: contact.stage,
            }}
          />
        }
        timeline={
          <Timeline
            entityType="contact"
            entityId={contact.id}
            initial={timeline.items.map(i => ({ ...i, occurredAt: i.occurredAt.toISOString() }))}
            initialCursor={timeline.nextCursor}
            currentUserId={ctx.userId}
            isOwner={ctx.role.owner}
            canWrite={!readOnly}
          />
        }
        links={
          <div className="space-y-6">
            {loyalty && (
              <LoyaltyBox
                contactId={contact.id}
                status={loyalty.status}
                history={loyalty.history.map(m => ({ id: m.id, delta: m.delta, label: movementLabel(m), createdAt: m.createdAt.toISOString() }))}
                isOwner={can(ctx.role, 'loyalty_rules', 'edit')}
                readOnly={!can(ctx.role, 'loyalty_desk', 'edit')}
              />
            )}
            {orders && (
              <OrdersBox
                orders={orders.rows}
                total={orders.total}
                newHref={can(ctx.role, 'orders', 'edit') || can(ctx.role, 'loyalty_desk', 'edit') ? `/ordini/nuovo?contatto=${contact.id}` : undefined}
              />
            )}
            {data.deals && <DealsBox deals={data.deals} newHref={can(ctx.role, 'sales', 'edit') ? `/trattative/nuova?contatto=${contact.id}` : undefined} />}
            {data.contracts && (
              <ContractsBox contracts={data.contracts} newHref={can(ctx.role, 'sales', 'edit') ? `/contratti/nuovo?contatto=${contact.id}` : undefined} />
            )}
            <RecordReminders ctx={ctx} link={{ contactId: contact.id }} />
            <RecordTasks ctx={ctx} link={{ contactId: contact.id }} />
            {mailingLists && (
              <ListsBox
                contactId={contact.id}
                lists={mailingLists}
                canEdit={can(ctx.role, 'lists', 'edit')}
                hasConsent={consents.email_marketing.status === 'granted'}
              />
            )}
            {automations && (
              <AutomationsBox
                contactId={contact.id}
                enrollments={automations}
                canExit={can(ctx.role, 'automations', 'send')}
                manual={can(ctx.role, 'automations', 'send') ? await manualAutomations(await currentServiceCtx()) : []}
              />
            )}
            {events && <EventsBox events={events} />}
            {data.referralCode !== undefined && <ReferralCodeBox contactId={contact.id} code={data.referralCode} readOnly={readOnly} />}
            <LinkedTo groups={data.linked} empty={null} />
            <TagPicker entityType="contact" entityId={contact.id} all={allTags} current={tags} readOnly={readOnly} />
            <CompanyLinks contactId={contact.id} links={companies} readOnly={readOnly} />
            <ConsentsCard contactId={contact.id} consents={consents} canErase={ctx.role.owner} readOnly={readOnly} />
            {!readOnly && <MergePicker keepId={contact.id} />}
          </div>
        }
      />
    </div>
  )
}
