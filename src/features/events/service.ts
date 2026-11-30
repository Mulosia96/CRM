import 'server-only'
import { checkLimit } from '@/features/billing/limits'
import { and, asc, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm'
import { z } from 'zod'
import { asMailRole, withUserDb, type Tx } from '@/db/client'
import { campaigns, contacts, eventPeople, events, listSubscriptions, mailingLists, segments, timelineEvents, type EventPersonStatus, type EventType } from '@/db/schema'
import { addSubscriptions } from '@/features/mailing-lists/service'
import { segmentWhere } from '@/features/segments/service'
import { phoneField, emailField } from '@/features/contacts/schema'
import { findDuplicateContacts } from '@/features/contacts/duplicates'
import { DEFAULT_NOTICE, recordConsent } from '@/features/gdpr/consents'
import { can, requirePermission } from '@/features/members/permissions'
import { recordTimeline } from '@/features/timeline/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'

export type EventRow = typeof events.$inferSelect
export type EventInput = { name: string; type: EventType; startsOn: string; endsOn: string; place?: string | null; notes?: string | null }

const DAY = /^\d{4}-\d{2}-\d{2}$/
const eventInput = z
  .object({
    name: z.string().trim().min(1, 'Dai un nome all’evento').max(200),
    type: z.enum(['promo', 'live']),
    startsOn: z.string().regex(DAY, 'La data di inizio non è valida'),
    endsOn: z.string().regex(DAY, 'La data di fine non è valida'),
    place: z
      .string()
      .trim()
      .max(200)
      .nullish()
      .transform(v => v || null),
    notes: z
      .string()
      .trim()
      .max(5000)
      .nullish()
      .transform(v => v || null),
  })
  .refine(e => e.endsOn >= e.startsOn, { message: 'La fine non può venire prima dell’inizio', path: ['endsOn'] })

const STATUSES: EventPersonStatus[] = ['invited', 'registered', 'present']
export const EVENT_STATUS_LABEL: Record<EventPersonStatus, string> = { invited: 'Invitato', registered: 'Iscritto', present: 'Presente' }

/** Today in Rome as YYYY-MM-DD: an event is "next" until the day it ends. */
function romeToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(now)
}

export async function listEvents(tx: Tx, accountId: string, now = new Date()): Promise<{ next: EventRow[]; past: EventRow[] }> {
  const today = romeToday(now)
  const next = await tx
    .select()
    .from(events)
    .where(and(eq(events.accountId, accountId), gte(events.endsOn, today)))
    .orderBy(asc(events.startsOn))
  const past = await tx
    .select()
    .from(events)
    .where(and(eq(events.accountId, accountId), lt(events.endsOn, today)))
    .orderBy(desc(events.startsOn))
    .limit(50)
  return { next, past }
}

export async function getEvent(tx: Tx, accountId: string, id: string): Promise<EventRow | null> {
  const [row] = await tx
    .select()
    .from(events)
    .where(and(eq(events.accountId, accountId), eq(events.id, id)))
  return row ?? null
}

export type EventPerson = { contactId: string; name: string; email: string | null; phone: string | null; status: EventPersonStatus }

export async function eventPeopleOf(tx: Tx, accountId: string, eventId: string): Promise<EventPerson[]> {
  return tx
    .select({
      contactId: contacts.id,
      name: sql<string>`coalesce(nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), ''), ${contacts.email}, ${contacts.phone}, 'Senza nome')`,
      email: contacts.email,
      phone: contacts.phone,
      status: eventPeople.status,
    })
    .from(eventPeople)
    .innerJoin(contacts, eq(contacts.id, eventPeople.contactId))
    .where(and(eq(eventPeople.accountId, accountId), eq(eventPeople.eventId, eventId), sql`${contacts.deletedAt} is null`))
    .orderBy(asc(contacts.firstName), asc(contacts.lastName))
}

export async function eventCampaigns(tx: Tx, accountId: string, eventId: string) {
  return tx
    .select({ id: campaigns.id, name: campaigns.name, status: campaigns.status, scheduledAt: campaigns.scheduledAt, sentAt: campaigns.sentAt })
    .from(campaigns)
    .where(and(eq(campaigns.accountId, accountId), eq(campaigns.eventId, eventId)))
    .orderBy(desc(campaigns.createdAt))
}

/** The events a person takes part in (the "Eventi" box of the contact page). */
export async function eventsOfContact(tx: Tx, accountId: string, contactId: string) {
  return tx
    .select({ id: events.id, name: events.name, startsOn: events.startsOn, status: eventPeople.status })
    .from(eventPeople)
    .innerJoin(events, eq(events.id, eventPeople.eventId))
    .where(and(eq(eventPeople.accountId, accountId), eq(eventPeople.contactId, contactId)))
    .orderBy(desc(events.startsOn))
}

export async function createEventFor(ctx: ServiceCtx, input: EventInput): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  const e = eventInput.safeParse(input)
  if (!e.success) return fail(e.error.issues[0].message, 'invalid')
  const [row] = await withUserDb(ctx.userId, tx =>
    tx
      .insert(events)
      .values({ ...e.data, accountId: ctx.accountId })
      .returning({ id: events.id }),
  )
  return ok({ id: row.id })
}

export async function updateEventFor(ctx: ServiceCtx, id: string, input: EventInput): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  const e = eventInput.safeParse(input)
  if (!e.success) return fail(e.error.issues[0].message, 'invalid')
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .update(events)
      .set(e.data)
      .where(and(eq(events.accountId, ctx.accountId), eq(events.id, id)))
      .returning({ id: events.id }),
  )
  return rows.length ? ok(null) : fail('Evento non trovato', 'not_found')
}

/** The campaigns of the event stay, no longer linked (the foreign key sets event_id to null). */
export async function deleteEventFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'delete')
  if (denied) return denied
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .delete(events)
      .where(and(eq(events.accountId, ctx.accountId), eq(events.id, id)))
      .returning({ id: events.id }),
  )
  return rows.length ? ok(null) : fail('Evento non trovato', 'not_found')
}

async function setStatus(tx: Tx, ctx: ServiceCtx, event: EventRow, contactId: string, status: EventPersonStatus) {
  await tx
    .insert(eventPeople)
    .values({ accountId: ctx.accountId, eventId: event.id, contactId, status })
    .onConflictDoUpdate({ target: [eventPeople.eventId, eventPeople.contactId], set: { status, updatedAt: new Date() } })
  await recordTimeline(tx, {
    accountId: ctx.accountId,
    entityType: 'contact',
    entityId: contactId,
    kind: 'event_status',
    actorUserId: ctx.userId,
    data: { eventId: event.id, eventName: event.name, status },
  })
}

export async function setEventPersonFor(ctx: ServiceCtx, eventId: string, contactId: string, status: EventPersonStatus): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  if (!STATUSES.includes(status)) return fail('Stato non valido', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const event = await getEvent(tx, ctx.accountId, eventId)
    if (!event) return fail('Evento non trovato', 'not_found')
    const [c] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.accountId, ctx.accountId), eq(contacts.id, contactId)))
    if (!c) return fail('Contatto non trovato', 'not_found')
    await setStatus(tx, ctx, event, contactId, status)
    if (status !== 'invited') await joinEventList(tx, ctx, event, contactId)
    return ok(null)
  })
}

/** Remove a person from the event (the contact stays). */
export async function removeEventPersonFor(ctx: ServiceCtx, eventId: string, contactId: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  await withUserDb(ctx.userId, tx =>
    tx.delete(eventPeople).where(and(eq(eventPeople.accountId, ctx.accountId), eq(eventPeople.eventId, eventId), eq(eventPeople.contactId, contactId))),
  )
  return ok(null)
}

const quickInput = z
  .object({
    name: z.string().trim().min(1, 'Scrivi il nome').max(200),
    phone: phoneField,
    email: emailField,
    consentEmail: z.boolean().optional(),
  })
  .refine(p => p.phone || p.email, { message: 'Scrivi il telefono o l’email' })

/**
 * "Aggiungi persona" at the stand: finds the person by phone or email (the same search as the import duplicates)
 * or creates them, links them as registered, and records the email consent if ticked.
 */
export async function quickAddPersonFor(
  ctx: ServiceCtx,
  eventId: string,
  input: { name: string; phone?: string | null; email?: string | null; consentEmail?: boolean },
): Promise<ActionResult<{ contactId: string; created: boolean }>> {
  const denied = requirePermission(ctx, 'contacts', 'edit') ?? requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  const p = quickInput.safeParse(input)
  if (!p.success) return fail(p.error.issues[0].message, 'invalid')
  const { name, phone, email, consentEmail } = p.data
  return withUserDb(ctx.userId, async tx => {
    const event = await getEvent(tx, ctx.accountId, eventId)
    if (!event) return fail('Evento non trovato', 'not_found')
    const [found] = await findDuplicateContacts(tx, ctx.accountId, { phone, email })
    let contactId = found?.id
    if (!contactId) {
      const over = await checkLimit(ctx.accountId, 'contacts')
      if (over) return over
      const [first, ...rest] = name.split(/\s+/)
      const [row] = await tx
        .insert(contacts)
        .values({ accountId: ctx.accountId, firstName: first, lastName: rest.join(' ') || null, phone, email, source: 'manual', createdBy: ctx.userId })
        .returning({ id: contacts.id })
      contactId = row.id
      await recordTimeline(tx, { accountId: ctx.accountId, entityType: 'contact', entityId: contactId, kind: 'created', actorUserId: ctx.userId })
    }
    await setStatus(tx, ctx, event, contactId, 'registered')
    if (consentEmail) await recordConsent(tx, ctx, contactId, 'email_marketing', 'granted', `Evento: ${event.name}`, DEFAULT_NOTICE.email_marketing)
    await joinEventList(tx, ctx, event, contactId)
    return ok({ contactId, created: !found })
  })
}

/**
 * Who signs up or comes to the event enters the list the business chose for it (plan tappa 10, Task 7), with the
 * same rules as every list: only with the email consent, never who left that list. It runs as the mail role, like
 * the site forms: whoever marks people at the stand may not manage lists, the choice of the list was made by who can.
 */
async function joinEventList(tx: Tx, ctx: ServiceCtx, event: EventRow, contactId: string) {
  if (!event.joinListId) return
  const listId = event.joinListId
  await asMailRole(tx, ctx.accountId, () => addSubscriptions(tx, ctx.accountId, listId, [contactId], 'event', ctx.userId))
}

/** The list where the people of the event enter, or none. Choosing it needs the lists too. */
export async function setEventListFor(ctx: ServiceCtx, eventId: string, listId: string | null): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit') ?? requirePermission(ctx, 'lists', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    if (listId) {
      const [list] = await tx
        .select({ id: mailingLists.id })
        .from(mailingLists)
        .where(and(eq(mailingLists.accountId, ctx.accountId), eq(mailingLists.id, listId)))
      if (!list) return fail('Lista non trovata', 'not_found')
    }
    const rows = await tx
      .update(events)
      .set({ joinListId: listId })
      .where(and(eq(events.accountId, ctx.accountId), eq(events.id, eventId)))
      .returning({ id: events.id })
    return rows.length ? ok(null) : fail('Evento non trovato', 'not_found')
  })
}

const INVITE_MAX = 5000

/** Invites at once the people of a list (who is subscribed) or of a segment of people. Who is already there stays as is. */
export async function inviteToEventFor(
  ctx: ServiceCtx,
  eventId: string,
  from: { listId: string } | { segmentId: string },
): Promise<ActionResult<{ added: number; already: number }>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit') ?? ('segmentId' in from ? requirePermission(ctx, 'segments', 'view') : null)
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const event = await getEvent(tx, ctx.accountId, eventId)
    if (!event) return fail('Evento non trovato', 'not_found')
    let ids: string[]
    if ('listId' in from) {
      const [list] = await tx
        .select({ id: mailingLists.id })
        .from(mailingLists)
        .where(and(eq(mailingLists.accountId, ctx.accountId), eq(mailingLists.id, from.listId)))
      if (!list) return fail('Lista non trovata', 'not_found')
      const rows = await tx
        .select({ id: listSubscriptions.contactId })
        .from(listSubscriptions)
        .innerJoin(contacts, eq(contacts.id, listSubscriptions.contactId))
        .where(and(eq(listSubscriptions.accountId, ctx.accountId), eq(listSubscriptions.listId, from.listId), eq(listSubscriptions.status, 'subscribed'), isNull(contacts.deletedAt)))
        .limit(INVITE_MAX + 1)
      ids = rows.map(r => r.id)
    } else {
      const [seg] = await tx
        .select({ objectType: segments.objectType })
        .from(segments)
        .where(and(eq(segments.accountId, ctx.accountId), eq(segments.id, from.segmentId)))
      if (!seg) return fail('Segmento non trovato', 'not_found')
      if (seg.objectType !== 'contact') return fail('Si invitano le persone: scegli un segmento di persone', 'invalid')
      const where = await segmentWhere(tx, ctx.accountId, from.segmentId, ctx.role)
      const rows = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.accountId, ctx.accountId), isNull(contacts.deletedAt), where))
        .limit(INVITE_MAX + 1)
      ids = rows.map(r => r.id)
    }
    if (ids.length > INVITE_MAX) return fail(`Sono più di ${INVITE_MAX.toLocaleString('it-IT')} persone: scegli un gruppo più piccolo`, 'invalid')
    if (ids.length === 0) return ok({ added: 0, already: 0 })
    const added = await tx
      .insert(eventPeople)
      .values(ids.map(contactId => ({ accountId: ctx.accountId, eventId, contactId, status: 'invited' as const })))
      .onConflictDoNothing()
      .returning({ contactId: eventPeople.contactId })
    if (added.length > 0)
      await tx.insert(timelineEvents).values(
        added.map(r => ({
          accountId: ctx.accountId,
          entityType: 'contact' as const,
          entityId: r.contactId,
          kind: 'event_status' as const,
          actorUserId: ctx.userId,
          data: { eventId: event.id, eventName: event.name, status: 'invited' },
        })),
      )
    return ok({ added: added.length, already: ids.length - added.length })
  })
}

/** For the event page: the lists to choose from, and the segments of people (only for who sees them). */
export async function eventListChoices(tx: Tx, accountId: string, role: ServiceCtx['role']) {
  const lists =
    can(role, 'lists', 'view') || can(role, 'campaigns', 'view')
      ? await tx.select({ id: mailingLists.id, name: mailingLists.name }).from(mailingLists).where(eq(mailingLists.accountId, accountId)).orderBy(asc(mailingLists.name))
      : []
  const segs = can(role, 'segments', 'view')
    ? await tx
        .select({ id: segments.id, name: segments.name })
        .from(segments)
        .where(and(eq(segments.accountId, accountId), eq(segments.objectType, 'contact')))
        .orderBy(asc(segments.name))
    : []
  return { lists, segments: segs }
}
