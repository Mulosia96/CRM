import 'server-only'
import { eq } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { bulkOperationItems, bulkOperations, type BulkKind } from '@/db/schema'

export type { BulkKind }

/** Record or relation touched by an operation (see bulk_operation_items). */
export type BulkEntityType =
  | 'contact'
  | 'company'
  | 'entity_tag'
  | 'contact_company'
  | 'timeline_event'
  | 'consent'
  | 'order'
  | 'loyalty_entry'
  | 'loyalty_card'
  | 'list_subscription'
  | 'email_message'
  | 'event_person'

type Snapshot = Record<string, unknown>

export type BulkRecorder = {
  created(entityType: BulkEntityType, id: string, after: Snapshot): void
  updated(entityType: BulkEntityType, id: string, before: Snapshot, after: Snapshot): void
  deleted(entityType: BulkEntityType, id: string, before: Snapshot): void
}

/** Dates become ISO strings so snapshots round-trip through JSON the same way every time. */
function plain(snapshot: Snapshot): Snapshot {
  return JSON.parse(JSON.stringify(snapshot)) as Snapshot
}

const CHUNK = 500

export async function runBulkOperation<T>(
  tx: Tx,
  ctx: { accountId: string; userId: string },
  kind: BulkKind,
  summary: string,
  fn: (rec: BulkRecorder) => Promise<T>,
): Promise<{ operationId: string; result: T }> {
  const [op] = await tx
    .insert(bulkOperations)
    .values({ accountId: ctx.accountId, kind, summary, createdBy: ctx.userId })
    .returning({ id: bulkOperations.id })

  const items: (typeof bulkOperationItems.$inferInsert)[] = []
  const push = (entityType: BulkEntityType, entityId: string, before: Snapshot | null, after: Snapshot | null) =>
    items.push({
      operationId: op.id,
      accountId: ctx.accountId,
      entityType,
      entityId,
      before: before ? plain(before) : null,
      after: after ? plain(after) : null,
    })

  const result = await fn({
    created: (t, id, after) => push(t, id, null, after),
    updated: (t, id, before, after) => push(t, id, before, after),
    deleted: (t, id, before) => push(t, id, before, null),
  })

  for (let i = 0; i < items.length; i += CHUNK) await tx.insert(bulkOperationItems).values(items.slice(i, i + CHUNK))
  await tx.update(bulkOperations).set({ itemCount: items.length }).where(eq(bulkOperations.id, op.id))
  return { operationId: op.id, result }
}
