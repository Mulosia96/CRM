import 'server-only'
import { createHash } from 'node:crypto'
import { and, eq, or, sql } from 'drizzle-orm'
import { withUserDb } from '@/db/client'
import { bulkOperationItems, contacts, entityTags, erasureLog, segmentMembers, timelineEvents } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'

/**
 * Right to be forgotten (design §5.17): removes the person and everything that mentions them
 * at once, without the trash. What remains is an anonymous line in erasure_log.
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
            sql`${bulkOperationItems.before} ->> 'id' = ${contactId}`,
            sql`${bulkOperationItems.after} ->> 'id' = ${contactId}`,
          ),
        ),
      )
    // Consents and company links go with the person (foreign keys on delete cascade).
    await tx.delete(contacts).where(eq(contacts.id, contactId))

    const reference = createHash('sha256').update(contactId).digest('hex')
    await tx.insert(erasureLog).values({ accountId: ctx.accountId, erasedBy: ctx.userId, reference })
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'erase_person', details: { reference } })
    return ok(null)
  })
}
