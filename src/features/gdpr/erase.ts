import 'server-only'
import { createHash } from 'node:crypto'
import { and, eq, inArray, or, sql } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { bulkOperationItems, contacts, entityTags, erasureLog, orders, segmentMembers, timelineEvents } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'

/** Duplicates merged into the person (and into those, and so on): they are the same human being. */
async function mergedInto(tx: Tx, accountId: string, contactId: string): Promise<string[]> {
  const found = new Set<string>()
  let frontier = [contactId]
  while (frontier.length > 0) {
    const events = await tx
      .select({ data: timelineEvents.data })
      .from(timelineEvents)
      .where(
        and(
          eq(timelineEvents.accountId, accountId),
          eq(timelineEvents.entityType, 'contact'),
          eq(timelineEvents.kind, 'merged'),
          inArray(timelineEvents.entityId, frontier),
        ),
      )
    frontier = events.map(e => String(e.data.mergedId ?? '')).filter(id => id && id !== contactId && !found.has(id))
    for (const id of frontier) found.add(id)
  }
  return [...found]
}

async function eraseOne(tx: Tx, ctx: ServiceCtx, contactId: string) {
  await tx.delete(entityTags).where(and(eq(entityTags.accountId, ctx.accountId), eq(entityTags.entityType, 'contact'), eq(entityTags.entityId, contactId)))
  await tx
    .delete(timelineEvents)
    .where(and(eq(timelineEvents.accountId, ctx.accountId), eq(timelineEvents.entityType, 'contact'), eq(timelineEvents.entityId, contactId)))
  await tx.delete(segmentMembers).where(and(eq(segmentMembers.accountId, ctx.accountId), eq(segmentMembers.entityId, contactId)))
  // Undo data may hold copies of the person (snapshots) or point at them.
  await tx
    .delete(bulkOperationItems)
    .where(
      and(
        eq(bulkOperationItems.accountId, ctx.accountId),
        or(
          eq(bulkOperationItems.entityId, contactId),
          sql`${bulkOperationItems.before} ->> 'entityId' = ${contactId}`,
          sql`${bulkOperationItems.after} ->> 'entityId' = ${contactId}`,
          sql`${bulkOperationItems.before} ->> 'contactId' = ${contactId}`,
          sql`${bulkOperationItems.after} ->> 'contactId' = ${contactId}`,
          sql`${bulkOperationItems.before} ->> 'id' = ${contactId}`,
          sql`${bulkOperationItems.after} ->> 'id' = ${contactId}`,
        ),
      ),
    )
  // Orders stay for the business's totals, without the person: contact_id becomes null with the
  // delete (foreign key), and the notes, which may hold an address or a name, are emptied now.
  await tx
    .update(orders)
    .set({ notes: null })
    .where(and(eq(orders.accountId, ctx.accountId), eq(orders.contactId, contactId)))
  // Consents, company links, the points card and its movements go with the person (on delete cascade).
  await tx.delete(contacts).where(and(eq(contacts.accountId, ctx.accountId), eq(contacts.id, contactId)))
  const reference = createHash('sha256').update(contactId).digest('hex')
  await tx.insert(erasureLog).values({ accountId: ctx.accountId, erasedBy: ctx.userId, reference })
  return reference
}

/**
 * Right to be forgotten (design §5.17): removes the person, the duplicates that were merged into
 * them and everything that mentions them, at once and without the trash. What remains is an
 * anonymous line per removed record in erasure_log.
 */
export async function erasePersonFor(ctx: ServiceCtx, contactId: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'erase_person')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const [c] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.accountId, ctx.accountId), eq(contacts.id, contactId)))
    if (!c) return fail('Contatto non trovato', 'not_found')

    const duplicates = await mergedInto(tx, ctx.accountId, contactId)
    const references: string[] = []
    for (const id of [...duplicates, contactId]) references.push(await eraseOne(tx, ctx, id))
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'erase_person', details: { references } })
    return ok(null)
  })
}
