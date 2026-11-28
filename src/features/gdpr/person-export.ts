import 'server-only'
import { and, asc, eq, inArray } from 'drizzle-orm'
import { withUserDb } from '@/db/client'
import {
  consents,
  emailMessages,
  eventPeople,
  events as eventsTable,
  listSubscriptions,
  loyaltyCards,
  loyaltyLedger,
  mailingLists,
  automationEnrollments,
  automations,
  orderLines,
  orders,
  timelineEvents,
} from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { companiesOfContact } from '@/features/companies/service'
import { getContact } from '@/features/contacts/service'
import { tagsOf } from '@/features/tags/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { formatEuro } from '@/lib/money'
import type { ServiceCtx } from '@/lib/service-ctx'
import { can, requirePermission } from '@/features/members/permissions'

/** Right of access (design §5.17): everything the CRM knows about one person, as JSON. */
export async function exportPersonFor(ctx: ServiceCtx, contactId: string): Promise<ActionResult<{ filename: string; json: string }>> {
  // Answering a person's request is part of working on contacts (everyone could, before roles): not the list export.
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const c = await getContact(tx, ctx.accountId, contactId)
    if (!c) return fail('Contatto non trovato', 'not_found')
    const [tagRows, companyRows, events, consentRows] = await Promise.all([
      tagsOf(tx, ctx.accountId, 'contact', contactId),
      companiesOfContact(tx, ctx.accountId, contactId),
      tx
        .select()
        .from(timelineEvents)
        .where(and(eq(timelineEvents.accountId, ctx.accountId), eq(timelineEvents.entityType, 'contact'), eq(timelineEvents.entityId, contactId)))
        .orderBy(asc(timelineEvents.occurredAt)),
      tx
        .select()
        .from(consents)
        .where(and(eq(consents.accountId, ctx.accountId), eq(consents.contactId, contactId)))
        .orderBy(asc(consents.recordedAt)),
    ])
    const orderRows = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.accountId, ctx.accountId), eq(orders.contactId, contactId)))
      .orderBy(asc(orders.orderedAt))
    const lineRows = orderRows.length
      ? await tx
          .select()
          .from(orderLines)
          .where(
            inArray(
              orderLines.orderId,
              orderRows.map(o => o.id),
            ),
          )
          .orderBy(asc(orderLines.position))
      : []
    const [card] = await tx
      .select()
      .from(loyaltyCards)
      .where(and(eq(loyaltyCards.accountId, ctx.accountId), eq(loyaltyCards.contactId, contactId)))
    const movements = await tx
      .select()
      .from(loyaltyLedger)
      .where(and(eq(loyaltyLedger.accountId, ctx.accountId), eq(loyaltyLedger.contactId, contactId)))
      .orderBy(asc(loyaltyLedger.createdAt))
    // Lists, emails and events only for a role that sees them, like orders and points (decision of Simone, 2026-11-04):
    // the export holds what the person who makes it can see.
    const seesLists = can(ctx.role, 'lists', 'view')
    const seesCampaigns = can(ctx.role, 'campaigns', 'view')
    const mail = {
      subscriptions: !seesLists
        ? []
        : await tx
            .select({
              list: mailingLists.name,
              status: listSubscriptions.status,
              source: listSubscriptions.source,
              subscribedAt: listSubscriptions.subscribedAt,
              unsubscribedAt: listSubscriptions.unsubscribedAt,
            })
            .from(listSubscriptions)
            .innerJoin(mailingLists, eq(mailingLists.id, listSubscriptions.listId))
            .where(and(eq(listSubscriptions.accountId, ctx.accountId), eq(listSubscriptions.contactId, contactId))),
      emails: !seesCampaigns
        ? []
        : await tx
            .select({
              subject: emailMessages.subject,
              kind: emailMessages.kind,
              status: emailMessages.status,
              sentAt: emailMessages.sentAt,
              openedAt: emailMessages.openedAt,
              firstClickAt: emailMessages.firstClickAt,
            })
            .from(emailMessages)
            .where(and(eq(emailMessages.accountId, ctx.accountId), eq(emailMessages.contactId, contactId)))
            .orderBy(asc(emailMessages.queuedAt)),
      events: !seesCampaigns
        ? []
        : await tx
            .select({ name: eventsTable.name, startsOn: eventsTable.startsOn, status: eventPeople.status })
            .from(eventPeople)
            .innerJoin(eventsTable, eq(eventsTable.id, eventPeople.eventId))
            .where(and(eq(eventPeople.accountId, ctx.accountId), eq(eventPeople.contactId, contactId))),
    }
    const seesAutomations = can(ctx.role, 'automations', 'view')
    const automationRows = !seesAutomations
      ? []
      : await tx
          .select({
            name: automations.name,
            status: automationEnrollments.status,
            exitReason: automationEnrollments.exitReason,
            enteredAt: automationEnrollments.enteredAt,
            finishedAt: automationEnrollments.finishedAt,
          })
          .from(automationEnrollments)
          .innerJoin(automations, eq(automations.id, automationEnrollments.automationId))
          .where(and(eq(automationEnrollments.accountId, ctx.accountId), eq(automationEnrollments.contactId, contactId)))
          .orderBy(asc(automationEnrollments.enteredAt))
    const iso = (d: Date | null) => d?.toISOString() ?? null
    const ENROLLMENT_STATE = { active: 'Dentro', done: 'Arrivata alla fine', exited: 'Uscita' } as const
    const data = {
      esportatoIl: new Date().toISOString(),
      persona: {
        nome: c.firstName,
        cognome: c.lastName,
        email: c.email,
        telefono: c.phone,
        dataDiNascita: c.birthDate,
        indirizzo: c.address,
        note: c.notes,
        origine: c.source,
        campiPersonalizzati: c.custom,
        creatoIl: c.createdAt.toISOString(),
      },
      etichette: tagRows.map(t => t.name),
      aziende: companyRows.map(l => ({ nome: l.name, ruolo: l.role, principale: l.isPrimary })),
      cronologia: events.map(e => ({ tipo: e.kind, quando: e.occurredAt.toISOString(), dettagli: e.data })),
      consensi: consentRows.map(r => ({ scopo: r.purpose, stato: r.status, origine: r.source, informativa: r.noticeText, quando: r.recordedAt.toISOString() })),
      ordini: orderRows.map(o => ({
        quando: o.orderedAt.toISOString(),
        canale: o.channel,
        stato: o.status,
        totale: formatEuro(o.totalCents),
        pagato: formatEuro(o.paidCents),
        note: o.notes,
        righe: lineRows
          .filter(l => l.orderId === o.id)
          .map(l => ({ prodotto: l.name, quantita: l.quantity, prezzo: formatEuro(l.unitPriceCents), omaggio: l.isReward })),
      })),
      punti: {
        iscritto: !!card,
        iscrittoIl: card?.enrolledAt.toISOString() ?? null,
        compleanno: card?.birthdayMonth ? { giorno: card.birthdayDay, mese: card.birthdayMonth } : null,
        saldo: movements.reduce((s, m) => s + m.delta, 0),
        movimenti: movements.map(m => ({ quando: m.createdAt.toISOString(), punti: m.delta, tipo: m.kind, nota: m.note })),
      },
      ...(seesLists && {
        mailingList: mail.subscriptions.map(s => ({
          lista: s.list,
          stato: s.status,
          origine: s.source,
          iscrittoIl: iso(s.subscribedAt),
          disiscrittoIl: iso(s.unsubscribedAt),
        })),
      }),
      ...(seesCampaigns && {
        emailRicevute: mail.emails.map(m => ({
          oggetto: m.subject,
          tipo: m.kind,
          esito: m.status,
          inviataIl: iso(m.sentAt),
          apertaIl: iso(m.openedAt),
          cliccataIl: iso(m.firstClickAt),
        })),
        eventi: mail.events.map(e => ({ evento: e.name, data: e.startsOn, stato: e.status })),
      }),
      ...(seesAutomations && {
        automazioni: automationRows.map(a => ({
          automazione: a.name,
          entrataIl: a.enteredAt.toISOString(),
          stato: ENROLLMENT_STATE[a.status],
          motivoUscita: a.exitReason,
          finitaIl: iso(a.finishedAt),
        })),
      }),
    }
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'export_person', entityType: 'contact', entityId: contactId })
    const slug =
      [c.firstName, c.lastName]
        .filter(Boolean)
        .join('-')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '') || 'contatto'
    return ok({ filename: `dati-persona-${slug}.json`, json: JSON.stringify(data, null, 2) })
  })
}
