import 'server-only'
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import {
  bulkOperationItems,
  bulkOperations,
  companies,
  consents,
  contactCompanies,
  contacts,
  entityTags,
  tags,
  timelineEvents,
  type BulkKind,
  type TaggableType,
} from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { checkCustomValues } from '@/features/custom-fields/apply'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { runBulkOperation } from './run'

export const UNDO_DAYS = 30

type RecordType = 'contact' | 'company'
type Snapshot = Record<string, unknown>

const tableOf = (t: RecordType) => (t === 'contact' ? contacts : companies)

/** Columns an undo puts back. Ids, account, creation data and search text are never touched. */
const RESTORABLE: Record<RecordType, string[]> = {
  contact: ['firstName', 'lastName', 'email', 'phone', 'birthDate', 'address', 'notes', 'custom', 'source', 'deletedAt'],
  company: ['name', 'vatNumber', 'taxCode', 'address', 'website', 'phone', 'email', 'industry', 'notes', 'custom', 'deletedAt'],
}

function restorableValues(type: RecordType, snapshot: Snapshot): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of RESTORABLE[type]) {
    if (!(key in snapshot)) continue
    const v = snapshot[key]
    out[key] = key === 'deletedAt' && typeof v === 'string' ? new Date(v) : v
  }
  return out
}

/** Removes a record together with the generic relations that do not cascade. */
async function hardDeleteRecord(tx: Tx, accountId: string, type: RecordType, id: string) {
  await tx.delete(entityTags).where(and(eq(entityTags.accountId, accountId), eq(entityTags.entityType, type), eq(entityTags.entityId, id)))
  await tx
    .delete(timelineEvents)
    .where(and(eq(timelineEvents.accountId, accountId), eq(timelineEvents.entityType, type), eq(timelineEvents.entityId, id)))
  const table = tableOf(type)
  await tx.delete(table).where(and(eq(table.accountId, accountId), eq(table.id, id)))
}

export type UndoResult = { restored: number; skipped: { entityId: string; reason: 'modified_after' | 'already_gone' }[] }

export async function undoBulkOperation(tx: Tx, ctx: ServiceCtx, operationId: string): Promise<ActionResult<UndoResult>> {
  const [op] = await tx
    .select()
    .from(bulkOperations)
    .where(and(eq(bulkOperations.accountId, ctx.accountId), eq(bulkOperations.id, operationId)))
  if (!op) return fail('Operazione non trovata', 'not_found')
  if (op.undoneAt) return fail('Questa operazione è già stata annullata', 'conflict')
  if (op.createdAt.getTime() < Date.now() - UNDO_DAYS * 24 * 3600 * 1000) {
    return fail(`Si possono annullare solo le operazioni degli ultimi ${UNDO_DAYS} giorni`, 'conflict')
  }
  if (op.createdBy !== ctx.userId && ctx.role !== 'owner') return fail('Puoi annullare solo le tue operazioni', 'forbidden')

  const items = await tx.select().from(bulkOperationItems).where(eq(bulkOperationItems.operationId, op.id)).orderBy(desc(bulkOperationItems.seq))
  const result: UndoResult = { restored: 0, skipped: [] }

  for (const item of items) {
    switch (item.entityType) {
      case 'contact':
      case 'company': {
        const type = item.entityType as RecordType
        const table = tableOf(type)
        const [current] = await tx
          .select({ updatedAt: table.updatedAt, deletedAt: table.deletedAt })
          .from(table)
          .where(and(eq(table.accountId, ctx.accountId), eq(table.id, item.entityId)))
        if (!current) {
          result.skipped.push({ entityId: item.entityId, reason: 'already_gone' })
          break
        }
        const changedSince = item.after
          ? current.updatedAt.getTime() > new Date(String(item.after.updatedAt)).getTime()
          : current.deletedAt === null // deleted by the operation, but restored or edited since
        if (changedSince) {
          result.skipped.push({ entityId: item.entityId, reason: 'modified_after' })
          break
        }
        if (!item.before) await hardDeleteRecord(tx, ctx.accountId, type, item.entityId)
        else await tx.update(table).set(restorableValues(type, item.before)).where(eq(table.id, item.entityId))
        result.restored++
        break
      }
      case 'entity_tag': {
        const after = item.after ?? {}
        await tx
          .delete(entityTags)
          .where(
            and(
              eq(entityTags.accountId, ctx.accountId),
              eq(entityTags.tagId, String(after.tagId)),
              eq(entityTags.entityType, String(after.entityType) as TaggableType),
              eq(entityTags.entityId, item.entityId),
            ),
          )
        break
      }
      case 'contact_company': {
        const after = item.after ?? {}
        await tx
          .delete(contactCompanies)
          .where(
            and(
              eq(contactCompanies.accountId, ctx.accountId),
              eq(contactCompanies.contactId, item.entityId),
              eq(contactCompanies.companyId, String(after.companyId)),
            ),
          )
        break
      }
      case 'consent': {
        const before = item.before ?? {}
        await tx
          .update(consents)
          .set({ contactId: String(before.contactId) })
          .where(and(eq(consents.accountId, ctx.accountId), eq(consents.id, item.entityId)))
        break
      }
      case 'timeline_event': {
        if (!item.before) {
          await tx.delete(timelineEvents).where(and(eq(timelineEvents.accountId, ctx.accountId), eq(timelineEvents.id, item.entityId)))
          break
        }
        const before = item.before
        await tx
          .update(timelineEvents)
          .set({ entityId: String(before.entityId) })
          .where(and(eq(timelineEvents.accountId, ctx.accountId), eq(timelineEvents.id, item.entityId)))
        break
      }
    }
  }

  await tx.update(bulkOperations).set({ undoneAt: new Date() }).where(eq(bulkOperations.id, op.id))
  await recordAudit(tx, {
    accountId: ctx.accountId,
    actorUserId: ctx.userId,
    action: 'undo',
    details: { operationId: op.id, kind: op.kind, summary: op.summary, restored: result.restored, skipped: result.skipped.length },
  })
  return ok(result)
}

export async function undoBulkOperationFor(ctx: ServiceCtx, operationId: string): Promise<ActionResult<UndoResult>> {
  return withUserDb(ctx.userId, tx => undoBulkOperation(tx, ctx, operationId))
}

export async function softDeleteFor(ctx: ServiceCtx, type: RecordType, ids: string[]): Promise<ActionResult<{ operationId: string }>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return fail('Nessuna riga selezionata', 'invalid')
  if (unique.length > 1) {
    const denied = requirePermission(ctx, 'bulk_delete')
    if (denied) return denied
  }
  const table = tableOf(type)
  return withUserDb(ctx.userId, async tx => {
    const label = type === 'contact' ? 'contatti' : 'aziende'
    const { operationId, result } = await runBulkOperation(tx, ctx, 'bulk_delete', `Eliminati ${unique.length} ${label}`, async rec => {
      const rows = await tx
        .select()
        .from(table)
        .where(and(eq(table.accountId, ctx.accountId), inArray(table.id, unique), isNull(table.deletedAt)))
      for (const row of rows) {
        await tx.update(table).set({ deletedAt: new Date() }).where(eq(table.id, row.id))
        rec.deleted(type, row.id, row)
      }
      return rows.length
    })
    if (result === 0) return fail('Niente da eliminare', 'not_found')
    if (unique.length > 1) {
      await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'bulk_delete', details: { type, count: result } })
    }
    return ok({ operationId })
  })
}

export async function restoreFromTrashFor(ctx: ServiceCtx, type: RecordType, ids: string[]): Promise<ActionResult<{ restored: number }>> {
  const table = tableOf(type)
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .update(table)
      .set({ deletedAt: null })
      .where(and(eq(table.accountId, ctx.accountId), inArray(table.id, ids), isNotNull(table.deletedAt)))
      .returning({ id: table.id }),
  )
  return ok({ restored: rows.length })
}

/** Permanently removes rows that are in the trash (owner only). */
export async function emptyFromTrashFor(ctx: ServiceCtx, type: RecordType, ids: string[]): Promise<ActionResult<{ removed: number }>> {
  const denied = requirePermission(ctx, 'bulk_delete')
  if (denied) return denied
  const table = tableOf(type)
  return withUserDb(ctx.userId, async tx => {
    const rows = await tx
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.accountId, ctx.accountId), inArray(table.id, ids), isNotNull(table.deletedAt)))
    for (const r of rows) await hardDeleteRecord(tx, ctx.accountId, type, r.id)
    // Undo data would otherwise keep a copy of what was just removed for good.
    if (rows.length > 0) {
      await tx.delete(bulkOperationItems).where(and(eq(bulkOperationItems.accountId, ctx.accountId), inArray(bulkOperationItems.entityId, rows.map(r => r.id))))
    }
    return ok({ removed: rows.length })
  })
}

export async function bulkTagFor(ctx: ServiceCtx, type: TaggableType, ids: string[], tagId: string): Promise<ActionResult<{ operationId: string; added: number }>> {
  return withUserDb(ctx.userId, async tx => {
    const [tag] = await tx
      .select({ id: tags.id, name: tags.name })
      .from(tags)
      .where(and(eq(tags.accountId, ctx.accountId), eq(tags.id, tagId)))
    if (!tag) return fail('Etichetta non trovata', 'not_found')
    const table = tableOf(type)
    const live = await tx
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.accountId, ctx.accountId), inArray(table.id, ids), isNull(table.deletedAt)))
    const { operationId, result } = await runBulkOperation(tx, ctx, 'bulk_tag', `Etichetta "${tag.name}" aggiunta`, async rec => {
      if (live.length === 0) return 0
      const added = await tx
        .insert(entityTags)
        .values(live.map(r => ({ accountId: ctx.accountId, tagId, entityType: type, entityId: r.id })))
        .onConflictDoNothing()
        .returning({ entityId: entityTags.entityId })
      for (const a of added) rec.created('entity_tag', a.entityId, { tagId, entityType: type })
      return added.length
    })
    return ok({ operationId, added: result })
  })
}

export type BulkField = 'address.city' | 'address.province' | `custom.${string}`

/** Sets one field to the same value on many rows (the "Modifica un campo" bulk action). */
export async function bulkUpdateFieldFor(
  ctx: ServiceCtx,
  type: RecordType,
  ids: string[],
  field: BulkField,
  rawValue: string,
): Promise<ActionResult<{ operationId: string; updated: number }>> {
  const table = tableOf(type)
  return withUserDb(ctx.userId, async tx => {
    let apply: (row: { address: Record<string, unknown>; custom: Record<string, unknown> }) => Record<string, unknown>
    if (field === 'address.city' || field === 'address.province') {
      const key = field.split('.')[1]
      const value = rawValue.trim()
      apply = row => {
        const address = { ...row.address }
        if (value) address[key] = value
        else delete address[key]
        return { address }
      }
    } else if (field.startsWith('custom.')) {
      const key = field.slice('custom.'.length)
      const checked = await checkCustomValues(tx, ctx.accountId, type, { [key]: rawValue })
      if (!checked.ok) return fail(checked.error, 'invalid')
      apply = row => ({ custom: { ...row.custom, ...checked.values } })
    } else {
      return fail('Campo non modificabile in massa', 'invalid')
    }

    const rows = await tx
      .select()
      .from(table)
      .where(and(eq(table.accountId, ctx.accountId), inArray(table.id, ids), isNull(table.deletedAt)))
      .orderBy(asc(table.id))
    const label = type === 'contact' ? 'contatti' : 'aziende'
    const { operationId } = await runBulkOperation(tx, ctx, 'bulk_update', `Modificati ${rows.length} ${label}`, async rec => {
      for (const row of rows) {
        const [after] = await tx.update(table).set(apply(row)).where(eq(table.id, row.id)).returning()
        rec.updated(type, row.id, row, after)
      }
    })
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'bulk_update', details: { type, field, count: rows.length } })
    return ok({ operationId, updated: rows.length })
  })
}

export type TrashRow = { id: string; type: RecordType; title: string; deletedAt: Date }

export async function listTrash(tx: Tx, accountId: string): Promise<TrashRow[]> {
  const people = await tx
    .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, email: contacts.email, deletedAt: contacts.deletedAt })
    .from(contacts)
    .where(and(eq(contacts.accountId, accountId), isNotNull(contacts.deletedAt)))
    .orderBy(desc(contacts.deletedAt))
    .limit(200)
  const orgs = await tx
    .select({ id: companies.id, name: companies.name, deletedAt: companies.deletedAt })
    .from(companies)
    .where(and(eq(companies.accountId, accountId), isNotNull(companies.deletedAt)))
    .orderBy(desc(companies.deletedAt))
    .limit(200)
  return [
    ...people.map(p => ({
      id: p.id,
      type: 'contact' as const,
      title: [p.firstName, p.lastName].filter(Boolean).join(' ') || p.email || 'Contatto senza nome',
      deletedAt: p.deletedAt!,
    })),
    ...orgs.map(o => ({ id: o.id, type: 'company' as const, title: o.name, deletedAt: o.deletedAt! })),
  ].sort((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime())
}

export type RecentOperation = { id: string; kind: BulkKind; summary: string; createdAt: Date; itemCount: number }

export async function listRecentOperations(tx: Tx, accountId: string): Promise<RecentOperation[]> {
  return tx
    .select({
      id: bulkOperations.id,
      kind: bulkOperations.kind,
      summary: bulkOperations.summary,
      createdAt: bulkOperations.createdAt,
      itemCount: bulkOperations.itemCount,
    })
    .from(bulkOperations)
    .where(
      and(
        eq(bulkOperations.accountId, accountId),
        isNull(bulkOperations.undoneAt),
        gt(bulkOperations.createdAt, sql`now() - make_interval(days => ${UNDO_DAYS})`),
      ),
    )
    .orderBy(desc(bulkOperations.createdAt))
    .limit(50)
}
