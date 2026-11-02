import 'server-only'
import { and, desc, eq, lt, or } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { companies, contacts, timelineEvents, type TimelineEntityType, type TimelineKind } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { requirePermission } from '@/features/members/permissions'

export type { TimelineKind }

export type TimelineItem = {
  id: string
  kind: TimelineKind
  occurredAt: Date
  actorUserId: string | null
  data: Record<string, unknown>
}

const PAGE = 20

export async function recordTimeline(
  tx: Tx,
  e: {
    accountId: string
    entityType: TimelineEntityType
    entityId: string
    kind: TimelineKind
    actorUserId: string | null
    data?: Record<string, unknown>
  },
): Promise<void> {
  await tx.insert(timelineEvents).values({ ...e, data: e.data ?? {} })
}

/** Cursor = "<occurredAt ISO>|<id>" of the last item shown. */
export async function listTimeline(
  tx: Tx,
  accountId: string,
  entityType: TimelineEntityType,
  entityId: string,
  cursor?: string,
): Promise<{ items: TimelineItem[]; nextCursor: string | null }> {
  let after = undefined
  if (cursor) {
    const [at, id] = cursor.split('|')
    const date = new Date(at)
    if (!Number.isNaN(date.getTime()) && id) {
      after = or(lt(timelineEvents.occurredAt, date), and(eq(timelineEvents.occurredAt, date), lt(timelineEvents.id, id)))
    }
  }
  const rows = await tx
    .select({
      id: timelineEvents.id,
      kind: timelineEvents.kind,
      occurredAt: timelineEvents.occurredAt,
      actorUserId: timelineEvents.actorUserId,
      data: timelineEvents.data,
    })
    .from(timelineEvents)
    .where(and(eq(timelineEvents.accountId, accountId), eq(timelineEvents.entityType, entityType), eq(timelineEvents.entityId, entityId), after))
    .orderBy(desc(timelineEvents.occurredAt), desc(timelineEvents.id))
    .limit(PAGE + 1)
  const items = rows.slice(0, PAGE)
  const last = items[items.length - 1]
  return { items, nextCursor: rows.length > PAGE && last ? `${last.occurredAt.toISOString()}|${last.id}` : null }
}

async function entityExists(tx: Tx, accountId: string, entityType: TimelineEntityType, entityId: string): Promise<boolean> {
  const table = entityType === 'contact' ? contacts : companies
  const rows = await tx
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.accountId, accountId), eq(table.id, entityId)))
  return rows.length > 0
}

const MAX_NOTE = 5000

export async function addNoteFor(ctx: ServiceCtx, entityType: TimelineEntityType, entityId: string, text: string): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const clean = text.trim()
  if (!clean) return fail('Scrivi il testo della nota', 'invalid')
  if (clean.length > MAX_NOTE) return fail('La nota è troppo lunga', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    if (!(await entityExists(tx, ctx.accountId, entityType, entityId))) return fail('Scheda non trovata', 'not_found')
    const [row] = await tx
      .insert(timelineEvents)
      .values({ accountId: ctx.accountId, entityType, entityId, kind: 'note', actorUserId: ctx.userId, data: { text: clean } })
      .returning({ id: timelineEvents.id })
    return ok({ id: row.id })
  })
}

async function editableNote(tx: Tx, ctx: ServiceCtx, id: string) {
  const [note] = await tx
    .select({ id: timelineEvents.id, actorUserId: timelineEvents.actorUserId })
    .from(timelineEvents)
    .where(and(eq(timelineEvents.accountId, ctx.accountId), eq(timelineEvents.id, id), eq(timelineEvents.kind, 'note')))
  if (!note) return { error: fail('Nota non trovata', 'not_found') }
  if (note.actorUserId !== ctx.userId && !ctx.role.owner) return { error: fail('Puoi cambiare solo le tue note', 'forbidden') }
  return { note }
}

export async function updateNoteFor(ctx: ServiceCtx, id: string, text: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const clean = text.trim()
  if (!clean) return fail('Scrivi il testo della nota', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const check = await editableNote(tx, ctx, id)
    if (check.error) return check.error
    await tx
      .update(timelineEvents)
      .set({ data: { text: clean.slice(0, MAX_NOTE), editedAt: new Date().toISOString() } })
      .where(eq(timelineEvents.id, id))
    return ok(null)
  })
}

export async function deleteNoteFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const check = await editableNote(tx, ctx, id)
    if (check.error) return check.error
    await tx.delete(timelineEvents).where(eq(timelineEvents.id, id))
    return ok(null)
  })
}
