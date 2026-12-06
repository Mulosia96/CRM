import 'server-only'
import { activeAutomationsUsing, blockedByAutomations } from '@/features/links/service'
import { and, count, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/admin'
import { withMailDb, withUserDb, type Tx } from '@/db/client'
import { contacts, listSubscriptions, mailingLists, segments, timelineEvents, type SubscriptionSource, type SubscriptionStatus } from '@/db/schema'
import { requirePermission } from '@/features/members/permissions'
import { segmentWhere } from '@/features/segments/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { isUniqueViolation } from '@/lib/sql-helpers'

export type MailingListRow = { id: string; name: string; description: string | null; segmentId: string | null; segmentName: string | null; subscribed: number }
export type SubscribeResult = { added: number; skippedNoConsent: number; skippedUnsubscribed: number; already: number }

const NAME_TAKEN = 'C’è già una lista con questo nome'
const listInput = z.object({ name: z.string().trim().min(1, 'Dai un nome alla lista').max(80), description: z.string().trim().max(300).optional() })
const CHUNK = 1000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function listMailingLists(tx: Tx, accountId: string): Promise<MailingListRow[]> {
  return tx
    .select({
      id: mailingLists.id,
      name: mailingLists.name,
      description: mailingLists.description,
      segmentId: mailingLists.segmentId,
      segmentName: segments.name,
      subscribed: sql<number>`(select count(*)::int from ${listSubscriptions} where ${listSubscriptions.listId} = ${mailingLists.id} and ${listSubscriptions.status} = 'subscribed')`,
    })
    .from(mailingLists)
    .leftJoin(segments, eq(segments.id, mailingLists.segmentId))
    .where(eq(mailingLists.accountId, accountId))
    .orderBy(mailingLists.name)
}

export async function createListFor(ctx: ServiceCtx, input: { name: string; description?: string }): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'lists', 'edit')
  if (denied) return denied
  const parsed = listInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0].message, 'invalid')
  try {
    const [row] = await withUserDb(ctx.userId, tx =>
      tx
        .insert(mailingLists)
        .values({ accountId: ctx.accountId, name: parsed.data.name, description: parsed.data.description || null })
        .returning({ id: mailingLists.id }),
    )
    return ok(row)
  } catch (e) {
    if (isUniqueViolation(e)) return fail(NAME_TAKEN, 'conflict')
    throw e
  }
}

export async function updateListFor(ctx: ServiceCtx, id: string, input: { name: string; description?: string }): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'lists', 'edit')
  if (denied) return denied
  const parsed = listInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0].message, 'invalid')
  try {
    const rows = await withUserDb(ctx.userId, tx =>
      tx
        .update(mailingLists)
        .set({ name: parsed.data.name, description: parsed.data.description || null })
        .where(and(eq(mailingLists.accountId, ctx.accountId), eq(mailingLists.id, id)))
        .returning({ id: mailingLists.id }),
    )
    return rows.length ? ok(null) : fail('Lista non trovata', 'not_found')
  } catch (e) {
    if (isUniqueViolation(e)) return fail(NAME_TAKEN, 'conflict')
    throw e
  }
}

/** Deletes the list and its subscriptions (people and their consents are not touched). */
export async function deleteListFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'lists', 'delete')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const blocked = blockedByAutomations(await activeAutomationsUsing(tx, ctx.accountId, id), 'La lista')
    if (blocked) return fail(blocked.replace('è usato', 'è usata').replace('eliminarlo', 'eliminarla'), 'conflict')
    const rows = await tx
      .delete(mailingLists)
      .where(and(eq(mailingLists.accountId, ctx.accountId), eq(mailingLists.id, id)))
      .returning({ id: mailingLists.id })
    return rows.length ? ok(null) : fail('Lista non trovata', 'not_found')
  })
}

/**
 * Subscribes people to a list (design 2026-11-02 §5.2): only who has the general consent to promotional emails,
 * never who left that list before (only the site form can bring them back, after a new confirmation).
 */
export async function addSubscriptions(
  tx: Tx,
  accountId: string,
  listId: string,
  contactIds: string[],
  source: Exclude<SubscriptionSource, 'form'>,
  actorUserId: string | null,
): Promise<SubscribeResult> {
  const result: SubscribeResult = { added: 0, skippedNoConsent: 0, skippedUnsubscribed: 0, already: 0 }
  const [list] = await tx
    .select({ name: mailingLists.name })
    .from(mailingLists)
    .where(and(eq(mailingLists.accountId, accountId), eq(mailingLists.id, listId)))
  if (!list) return result
  const unique = [...new Set(contactIds)].filter(id => UUID.test(id))
  for (let i = 0; i < unique.length; i += CHUNK) {
    const ids = unique.slice(i, i + CHUNK)
    const existing = await tx
      .select({ contactId: listSubscriptions.contactId, status: listSubscriptions.status })
      .from(listSubscriptions)
      .where(and(eq(listSubscriptions.listId, listId), inArray(listSubscriptions.contactId, ids)))
    const known = new Map<string, SubscriptionStatus>(existing.map(e => [e.contactId, e.status]))
    for (const s of known.values()) {
      if (s === 'unsubscribed') result.skippedUnsubscribed++
      else result.already++
    }
    const candidates = ids.filter(id => !known.has(id))
    if (candidates.length === 0) continue
    // Ids come from the browser (bulk actions): always as query parameters, never pasted into the SQL.
    const consenting = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(
        and(
          eq(contacts.accountId, accountId),
          isNull(contacts.deletedAt),
          inArray(contacts.id, candidates),
          sql`(select status from consents where account_id = ${accountId} and contact_id = ${contacts.id} and purpose = 'email_marketing' order by recorded_at desc limit 1) = 'granted'`,
        ),
      )
    const admitted = new Set(consenting.map(r => r.id))
    result.skippedNoConsent += candidates.length - admitted.size
    if (admitted.size === 0) continue
    const now = new Date()
    const inserted = await tx
      .insert(listSubscriptions)
      .values([...admitted].map(contactId => ({ accountId, listId, contactId, status: 'subscribed' as const, source, subscribedAt: now })))
      .onConflictDoNothing()
      .returning({ contactId: listSubscriptions.contactId })
    result.added += inserted.length
    if (inserted.length > 0) {
      await tx.insert(timelineEvents).values(
        inserted.map(r => ({
          accountId,
          entityType: 'contact' as const,
          entityId: r.contactId,
          kind: 'list_subscribed' as const,
          actorUserId,
          data: { listId, listName: list.name, source },
        })),
      )
    }
  }
  return result
}

export async function subscribeFor(
  ctx: ServiceCtx,
  listId: string,
  contactIds: string[],
  source: Exclude<SubscriptionSource, 'form'>,
): Promise<ActionResult<SubscribeResult>> {
  const denied = requirePermission(ctx, 'lists', 'edit')
  if (denied) return denied
  return ok(await withUserDb(ctx.userId, tx => addSubscriptions(tx, ctx.accountId, listId, contactIds, source, ctx.userId)))
}

/** Takes a person out of a list by hand (they will not come back by segment, import or by hand). */
export async function unsubscribeFor(ctx: ServiceCtx, listId: string, contactId: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'lists', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const rows = await tx
      .update(listSubscriptions)
      .set({ status: 'unsubscribed', unsubscribedAt: new Date(), confirmTokenHash: null })
      .where(and(eq(listSubscriptions.accountId, ctx.accountId), eq(listSubscriptions.listId, listId), eq(listSubscriptions.contactId, contactId)))
      .returning({ listId: listSubscriptions.listId })
    if (rows.length === 0) return fail('Questa persona non è nella lista', 'not_found')
    const [list] = await tx.select({ name: mailingLists.name }).from(mailingLists).where(eq(mailingLists.id, listId))
    await tx.insert(timelineEvents).values({
      accountId: ctx.accountId,
      entityType: 'contact',
      entityId: contactId,
      kind: 'list_unsubscribed',
      actorUserId: ctx.userId,
      data: { listId, listName: list?.name, source: 'A mano' },
    })
    return ok(null)
  })
}

async function segmentMemberIds(tx: Tx, accountId: string, segmentId: string): Promise<string[]> {
  const where = await segmentWhere(tx, accountId, segmentId)
  const rows = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.accountId, accountId), isNull(contacts.deletedAt), where))
  return rows.map(r => r.id)
}

/**
 * A list from a segment: "snapshot" takes who is in the segment now; "linked" also takes, later,
 * who enters the segment (who leaves the segment stays in the list).
 */
export async function listFromSegmentFor(
  ctx: ServiceCtx,
  input: { name: string; segmentId: string; mode: 'snapshot' | 'linked' },
): Promise<ActionResult<{ id: string } & SubscribeResult>> {
  const denied = requirePermission(ctx, 'lists', 'edit') ?? requirePermission(ctx, 'segments', 'view')
  if (denied) return denied
  const parsed = listInput.safeParse({ name: input.name })
  if (!parsed.success) return fail(parsed.error.issues[0].message, 'invalid')
  try {
    return await withUserDb(ctx.userId, async tx => {
      const [seg] = await tx
        .select({ id: segments.id, objectType: segments.objectType })
        .from(segments)
        .where(and(eq(segments.accountId, ctx.accountId), eq(segments.id, input.segmentId)))
      if (!seg) return fail('Segmento non trovato', 'not_found')
      if (seg.objectType !== 'contact') return fail('Una mailing list si fa da un segmento di persone', 'invalid')
      const [list] = await tx
        .insert(mailingLists)
        .values({ accountId: ctx.accountId, name: parsed.data.name, segmentId: input.mode === 'linked' ? seg.id : null })
        .returning({ id: mailingLists.id })
      const ids = await segmentMemberIds(tx, ctx.accountId, seg.id)
      const r = await addSubscriptions(tx, ctx.accountId, list.id, ids, 'segment', ctx.userId)
      return ok({ id: list.id, ...r })
    })
  } catch (e) {
    if (isUniqueViolation(e)) return fail(NAME_TAKEN, 'conflict')
    throw e
  }
}

/** Worker: brings into every linked list who entered its segment since last time (one account, or all). */
export async function syncLinkedLists(accountId?: string): Promise<number> {
  const linked = await adminDb
    .select({ id: mailingLists.id, accountId: mailingLists.accountId, segmentId: mailingLists.segmentId })
    .from(mailingLists)
    .where(and(isNotNull(mailingLists.segmentId), accountId ? eq(mailingLists.accountId, accountId) : undefined))
  let added = 0
  for (const l of linked) {
    // A list whose segment no longer works (a deleted field…) is skipped: the others keep syncing.
    try {
      added += await withMailDb(l.accountId, async tx => {
        const ids = await segmentMemberIds(tx, l.accountId, l.segmentId!)
        return (await addSubscriptions(tx, l.accountId, l.id, ids, 'segment', null)).added
      })
    } catch (e) {
      console.error(`[email] lista ${l.id} non aggiornata dal segmento: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return added
}

export type ListStats = { subscribed: number; pending: number; joined30d: number; left30d: number; bySource: { source: SubscriptionSource; count: number }[] }

/** Numbers of a list: who is in, who joined and left in the last 30 days, and where they came from. */
export async function listStats(tx: Tx, accountId: string, listId: string, now = new Date()): Promise<ListStats> {
  const since = new Date(now.getTime() - 30 * 86_400_000).toISOString()
  const where = and(eq(listSubscriptions.accountId, accountId), eq(listSubscriptions.listId, listId))
  const [totals] = await tx
    .select({
      subscribed: sql<number>`count(*) filter (where ${listSubscriptions.status} = 'subscribed')::int`,
      pending: sql<number>`count(*) filter (where ${listSubscriptions.status} = 'pending')::int`,
      joined30d: sql<number>`count(*) filter (where ${listSubscriptions.subscribedAt} >= ${since}::timestamptz)::int`,
      left30d: sql<number>`count(*) filter (where ${listSubscriptions.unsubscribedAt} >= ${since}::timestamptz)::int`,
    })
    .from(listSubscriptions)
    .where(where)
  const bySource = await tx
    .select({ source: listSubscriptions.source, count: count() })
    .from(listSubscriptions)
    .where(and(where, eq(listSubscriptions.status, 'subscribed')))
    .groupBy(listSubscriptions.source)
    .orderBy(desc(count()))
  return { ...totals, bySource }
}

export type ListMember = { contactId: string; name: string; email: string | null; status: SubscriptionStatus; source: SubscriptionSource; since: Date | null }

export async function listMembers(tx: Tx, accountId: string, listId: string, page = 1, pageSize = 50): Promise<{ rows: ListMember[]; total: number }> {
  const where = and(eq(listSubscriptions.accountId, accountId), eq(listSubscriptions.listId, listId))
  const rows = await tx
    .select({
      contactId: listSubscriptions.contactId,
      name: sql<string>`coalesce(nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), ''), ${contacts.email}, 'Senza nome')`,
      email: contacts.email,
      status: listSubscriptions.status,
      source: listSubscriptions.source,
      since: sql<Date | null>`coalesce(${listSubscriptions.unsubscribedAt}, ${listSubscriptions.subscribedAt}, ${listSubscriptions.createdAt})`,
    })
    .from(listSubscriptions)
    .innerJoin(contacts, eq(contacts.id, listSubscriptions.contactId))
    .where(where)
    .orderBy(listSubscriptions.status, contacts.firstName)
    .limit(pageSize)
    .offset((page - 1) * pageSize)
  const [{ n }] = await tx.select({ n: count() }).from(listSubscriptions).where(where)
  return { rows, total: n }
}

export type ContactListState = { listId: string; name: string; status: SubscriptionStatus | null }

/** All the lists of the business, with the state of one person in each (null = never subscribed). */
export async function listsOfContact(tx: Tx, accountId: string, contactId: string): Promise<ContactListState[]> {
  return tx
    .select({ listId: mailingLists.id, name: mailingLists.name, status: listSubscriptions.status })
    .from(mailingLists)
    .leftJoin(listSubscriptions, and(eq(listSubscriptions.listId, mailingLists.id), eq(listSubscriptions.contactId, contactId)))
    .where(eq(mailingLists.accountId, accountId))
    .orderBy(mailingLists.name)
}
