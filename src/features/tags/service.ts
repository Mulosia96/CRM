import 'server-only'
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { entityTags, tags, type TaggableType } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { requirePermission } from '@/features/members/permissions'
import { companies, contacts } from '@/db/schema'
import { recordTimeline } from '@/features/timeline/service'

export const TAG_COLORS = ['slate', 'red', 'amber', 'green', 'teal', 'blue', 'violet', 'pink'] as const
export type TagColor = (typeof TAG_COLORS)[number]
export type Tag = { id: string; name: string; color: string }

export async function listTags(tx: Tx, accountId: string): Promise<Tag[]> {
  return tx
    .select({ id: tags.id, name: tags.name, color: tags.color })
    .from(tags)
    .where(eq(tags.accountId, accountId))
    .orderBy(asc(sql`lower(${tags.name})`))
}

function cleanTag(input: { name: string; color: string }): { name: string; color: TagColor } | null {
  const name = input.name.trim()
  if (!name) return null
  const color = (TAG_COLORS as readonly string[]).includes(input.color) ? (input.color as TagColor) : 'slate'
  return { name, color }
}

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } }
  return err?.code === '23505' || err?.cause?.code === '23505'
}

export async function createTagFor(ctx: ServiceCtx, input: { name: string; color: string }): Promise<ActionResult<Tag>> {
  // Tags are also created on the fly while tagging a contact: renaming and deleting them is a setting.
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  const t = cleanTag(input)
  if (!t) return fail('Scrivi il nome dell’etichetta', 'invalid')
  try {
    const [row] = await withUserDb(ctx.userId, tx =>
      tx.insert(tags).values({ accountId: ctx.accountId, ...t }).returning({ id: tags.id, name: tags.name, color: tags.color }),
    )
    return ok(row)
  } catch (e) {
    if (isUniqueViolation(e)) return fail('Esiste già un’etichetta con questo nome', 'conflict')
    throw e
  }
}

export async function updateTagFor(ctx: ServiceCtx, id: string, input: { name: string; color: string }): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  const t = cleanTag(input)
  if (!t) return fail('Scrivi il nome dell’etichetta', 'invalid')
  try {
    await withUserDb(ctx.userId, tx => tx.update(tags).set(t).where(and(eq(tags.accountId, ctx.accountId), eq(tags.id, id))))
    return ok(null)
  } catch (e) {
    if (isUniqueViolation(e)) return fail('Esiste già un’etichetta con questo nome', 'conflict')
    throw e
  }
}

/** Removes the tag from every record, with no undo: owner only, like other mass deletions (design §5.1). */
export async function deleteTagFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  await withUserDb(ctx.userId, tx => tx.delete(tags).where(and(eq(tags.accountId, ctx.accountId), eq(tags.id, id))))
  return ok(null)
}

/** Ids among `ids` that are records of the account. */
async function ownEntityIds(tx: Tx, accountId: string, entityType: TaggableType, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const table = entityType === 'contact' ? contacts : companies
  const rows = await tx
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.accountId, accountId), inArray(table.id, ids)))
  return new Set(rows.map(r => r.id))
}

async function ownTagIds(tx: Tx, accountId: string, tagIds: string[]): Promise<Set<string>> {
  if (tagIds.length === 0) return new Set()
  const rows = await tx
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.accountId, accountId), inArray(tags.id, tagIds)))
  return new Set(rows.map(r => r.id))
}

/** Replaces the tags of one person or company. */
export async function setEntityTagsFor(ctx: ServiceCtx, entityType: TaggableType, entityId: string, tagIds: string[]): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const unique = [...new Set(tagIds)]
    const own = await ownTagIds(tx, ctx.accountId, unique)
    if (own.size !== unique.length) return fail('Etichetta non trovata', 'not_found')
    if ((await ownEntityIds(tx, ctx.accountId, entityType, [entityId])).size === 0) return fail('Scheda non trovata', 'not_found')
    const before = new Set((await tagsOf(tx, ctx.accountId, entityType, entityId)).map(t => t.id))
    const added = unique.filter(id => !before.has(id))
    await tx
      .delete(entityTags)
      .where(and(eq(entityTags.accountId, ctx.accountId), eq(entityTags.entityType, entityType), eq(entityTags.entityId, entityId)))
    if (unique.length > 0) {
      await tx.insert(entityTags).values(unique.map(tagId => ({ accountId: ctx.accountId, tagId, entityType, entityId })))
    }
    if (added.length > 0) {
      const names = (await listTags(tx, ctx.accountId)).filter(t => added.includes(t.id)).map(t => t.name)
      await recordTimeline(tx, { accountId: ctx.accountId, entityType, entityId, kind: 'tag_added', actorUserId: ctx.userId, data: { tags: names } })
    }
    return ok(null)
  })
}

export async function addTagToManyFor(ctx: ServiceCtx, entityType: TaggableType, entityIds: string[], tagId: string): Promise<ActionResult<{ added: number }>> {
  const denied = requirePermission(ctx, 'contacts', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const own = await ownTagIds(tx, ctx.accountId, [tagId])
    if (own.size === 0) return fail('Etichetta non trovata', 'not_found')
    const owned = [...(await ownEntityIds(tx, ctx.accountId, entityType, entityIds))]
    if (owned.length === 0) return ok({ added: 0 })
    const added = await tx
      .insert(entityTags)
      .values(owned.map(entityId => ({ accountId: ctx.accountId, tagId, entityType, entityId })))
      .onConflictDoNothing()
      .returning({ entityId: entityTags.entityId })
    return ok({ added: added.length })
  })
}

export async function tagsOf(tx: Tx, accountId: string, entityType: TaggableType, entityId: string): Promise<Tag[]> {
  return tx
    .select({ id: tags.id, name: tags.name, color: tags.color })
    .from(entityTags)
    .innerJoin(tags, eq(tags.id, entityTags.tagId))
    .where(and(eq(entityTags.accountId, accountId), eq(entityTags.entityType, entityType), eq(entityTags.entityId, entityId)))
    .orderBy(asc(sql`lower(${tags.name})`))
}

/** Tags of many rows at once, for list pages. */
export async function tagsForEntities(tx: Tx, accountId: string, entityType: TaggableType, entityIds: string[]): Promise<Record<string, Tag[]>> {
  if (entityIds.length === 0) return {}
  const rows = await tx
    .select({ entityId: entityTags.entityId, id: tags.id, name: tags.name, color: tags.color })
    .from(entityTags)
    .innerJoin(tags, eq(tags.id, entityTags.tagId))
    .where(and(eq(entityTags.accountId, accountId), eq(entityTags.entityType, entityType), inArray(entityTags.entityId, entityIds)))
  const out: Record<string, Tag[]> = {}
  for (const r of rows) (out[r.entityId] ??= []).push({ id: r.id, name: r.name, color: r.color })
  return out
}
