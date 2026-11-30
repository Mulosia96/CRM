import 'server-only'
import { activeAutomationsUsing, blockedByAutomations } from '@/features/links/service'
import { and, asc, count, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { companies, contacts, segmentMembers, segments } from '@/db/schema'
import { listCustomFields } from '@/features/custom-fields/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { getProgram } from '@/features/loyalty/program'
import { compileFilter, FilterError, HiddenFieldError, type SegmentLookup } from './compile'
import type { FilterGroup, ObjectType } from './types'
import { requirePermission, type RoleGrant } from '@/features/members/permissions'

export type SegmentRow = {
  id: string
  name: string
  objectType: ObjectType
  kind: 'dynamic' | 'static'
  definition: FilterGroup | null
  updatedAt: Date
}

export async function listSegments(tx: Tx, accountId: string, objectType?: ObjectType): Promise<SegmentRow[]> {
  const rows = await tx
    .select({
      id: segments.id,
      name: segments.name,
      objectType: segments.objectType,
      kind: segments.kind,
      definition: segments.definition,
      updatedAt: segments.updatedAt,
    })
    .from(segments)
    .where(and(eq(segments.accountId, accountId), objectType ? eq(segments.objectType, objectType) : undefined))
    .orderBy(asc(sql`lower(${segments.name})`))
  return rows.map(r => ({ ...r, definition: (r.definition as FilterGroup | null) ?? null }))
}

export async function segmentLookup(tx: Tx, accountId: string): Promise<SegmentLookup> {
  const all = await listSegments(tx, accountId)
  return new Map(all.map(s => [s.id, { objectType: s.objectType, kind: s.kind, definition: s.definition }]))
}

/** WHERE fragment that selects the rows of a filter, for lists, exports and later stages. */
export async function filterWhere(tx: Tx, accountId: string, objectType: ObjectType, def: FilterGroup, role?: RoleGrant): Promise<SQL> {
  return compileFilter(def, {
    objectType,
    accountId,
    defs: await listCustomFields(tx, accountId, objectType),
    segments: await segmentLookup(tx, accountId),
    loyalty: await getProgram(tx, accountId),
    role,
  })
}

/** WHERE fragment for the members of a segment; a segment of another account matches nothing. */
export async function segmentWhere(tx: Tx, accountId: string, segmentId: string, role?: RoleGrant): Promise<SQL> {
  const lookup = await segmentLookup(tx, accountId)
  const seg = lookup.get(segmentId)
  if (!seg) return sql`false`
  return compileFilter(
    { match: 'all', conditions: [{ field: 'segment', op: 'in_segment', value: segmentId }] },
    {
      objectType: seg.objectType,
      accountId,
      defs: await listCustomFields(tx, accountId, seg.objectType),
      segments: lookup,
      loyalty: await getProgram(tx, accountId),
      role,
    },
  )
}

/**
 * Number of people or companies in a segment, or null when its definition no longer works
 * (for example it uses a custom field that was deleted): pages show "da correggere" instead of failing.
 */
/** People in the segment; null when the definition no longer works, 'hidden' when it uses data the role cannot see. */
export async function countSegment(tx: Tx, accountId: string, segmentId: string, role?: RoleGrant): Promise<SegmentCount> {
  const [seg] = await tx
    .select({ objectType: segments.objectType })
    .from(segments)
    .where(and(eq(segments.accountId, accountId), eq(segments.id, segmentId)))
  if (!seg) return 0
  const table = seg.objectType === 'contact' ? contacts : companies
  let where: SQL
  try {
    where = await segmentWhere(tx, accountId, segmentId, role)
  } catch (e) {
    if (e instanceof HiddenFieldError) return 'hidden'
    if (e instanceof FilterError) return null
    throw e
  }
  const [{ n }] = await tx
    .select({ n: count() })
    .from(table)
    .where(and(eq(table.accountId, accountId), isNull(table.deletedAt), where))
  return n
}

export type SegmentCount = number | null | 'hidden'

type SegmentInput = {
  name: string
  objectType: ObjectType
  kind: 'dynamic' | 'static'
  definition?: FilterGroup
  entityIds?: string[]
}

async function validateDefinition(tx: Tx, accountId: string, objectType: ObjectType, def: FilterGroup, role?: RoleGrant): Promise<string | null> {
  try {
    await filterWhere(tx, accountId, objectType, def, role)
    return null
  } catch (e) {
    if (e instanceof FilterError) return e.message
    throw e
  }
}

export async function saveSegmentFor(ctx: ServiceCtx, input: SegmentInput): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'segments', 'edit')
  if (denied) return denied
  const name = input.name.trim()
  if (!name) return fail('Dai un nome al segmento', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    if (input.kind === 'dynamic') {
      const error = await validateDefinition(tx, ctx.accountId, input.objectType, input.definition ?? { match: 'all', conditions: [] }, ctx.role)
      if (error) return fail(error, 'invalid')
    }
    const [row] = await tx
      .insert(segments)
      .values({
        accountId: ctx.accountId,
        name,
        objectType: input.objectType,
        kind: input.kind,
        definition: input.kind === 'dynamic' ? (input.definition ?? { match: 'all', conditions: [] }) : null,
        createdBy: ctx.userId,
      })
      .returning({ id: segments.id })
    if (input.kind === 'static' && input.entityIds?.length) await addMembers(tx, ctx, row.id, input.objectType, input.entityIds)
    return ok({ id: row.id })
  })
}

export async function updateSegmentFor(ctx: ServiceCtx, id: string, input: { name: string; definition?: FilterGroup }): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'segments', 'edit')
  if (denied) return denied
  const name = input.name.trim()
  if (!name) return fail('Dai un nome al segmento', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const [seg] = await tx
      .select()
      .from(segments)
      .where(and(eq(segments.accountId, ctx.accountId), eq(segments.id, id)))
    if (!seg) return fail('Segmento non trovato', 'not_found')
    if (seg.kind === 'dynamic' && input.definition) {
      const error = await validateDefinition(tx, ctx.accountId, seg.objectType, input.definition, ctx.role)
      if (error) return fail(error, 'invalid')
    }
    await tx
      .update(segments)
      .set({ name, updatedAt: new Date(), ...(seg.kind === 'dynamic' && input.definition ? { definition: input.definition } : {}) })
      .where(eq(segments.id, id))
    return ok(null)
  })
}

export async function deleteSegmentFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'segments', 'delete')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const blocked = blockedByAutomations(await activeAutomationsUsing(tx, ctx.accountId, id), 'Il segmento')
    if (blocked) return fail(blocked, 'conflict')
    await tx.delete(segments).where(and(eq(segments.accountId, ctx.accountId), eq(segments.id, id)))
    return ok(null)
  })
}

async function addMembers(tx: Tx, ctx: ServiceCtx, segmentId: string, objectType: ObjectType, ids: string[]): Promise<number> {
  const table = objectType === 'contact' ? contacts : companies
  const own = await tx
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.accountId, ctx.accountId), inArray(table.id, [...new Set(ids)])))
  if (own.length === 0) return 0
  const added = await tx
    .insert(segmentMembers)
    .values(own.map(r => ({ segmentId, accountId: ctx.accountId, entityId: r.id })))
    .onConflictDoNothing()
    .returning({ id: segmentMembers.entityId })
  return added.length
}

async function staticSegment(tx: Tx, ctx: ServiceCtx, segmentId: string) {
  const [seg] = await tx
    .select()
    .from(segments)
    .where(and(eq(segments.accountId, ctx.accountId), eq(segments.id, segmentId)))
  if (!seg) return { error: fail('Segmento non trovato', 'not_found') }
  if (seg.kind !== 'static') return { error: fail('Si possono aggiungere persone solo ai segmenti fissi', 'invalid') }
  return { seg }
}

export async function addToStaticSegmentFor(ctx: ServiceCtx, segmentId: string, ids: string[]): Promise<ActionResult<{ added: number }>> {
  const denied = requirePermission(ctx, 'segments', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const check = await staticSegment(tx, ctx, segmentId)
    if (check.error) return check.error
    return ok({ added: await addMembers(tx, ctx, segmentId, check.seg.objectType, ids) })
  })
}

export async function removeFromStaticSegmentFor(ctx: ServiceCtx, segmentId: string, ids: string[]): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'segments', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const check = await staticSegment(tx, ctx, segmentId)
    if (check.error) return check.error
    await tx
      .delete(segmentMembers)
      .where(and(eq(segmentMembers.accountId, ctx.accountId), eq(segmentMembers.segmentId, segmentId), inArray(segmentMembers.entityId, ids)))
    return ok(null)
  })
}

/** How many people or companies a filter selects now (the starting points of /segmenti/nuovo). */
export async function countFilter(tx: Tx, accountId: string, objectType: ObjectType, def: FilterGroup, role?: RoleGrant): Promise<SegmentCount> {
  const table = objectType === 'contact' ? contacts : companies
  let where: SQL
  try {
    where = await filterWhere(tx, accountId, objectType, def, role)
  } catch (e) {
    if (e instanceof HiddenFieldError) return 'hidden'
    if (e instanceof FilterError) return null
    throw e
  }
  const [{ n }] = await tx
    .select({ n: count() })
    .from(table)
    .where(and(eq(table.accountId, accountId), isNull(table.deletedAt), where))
  return n
}

export type MemberRow = { id: string; label: string; detail: string | null }

const personLabel = sql<string>`coalesce(nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), ''), ${contacts.email}, ${contacts.phone}, 'Senza nome')`

/** The members of a static segment, by name (tappa 10, Task 6). */
export async function staticMembers(tx: Tx, accountId: string, segmentId: string, objectType: ObjectType, limit = 500): Promise<{ rows: MemberRow[]; total: number }> {
  const inSegment = sql`in (select ${segmentMembers.entityId} from ${segmentMembers} where ${segmentMembers.accountId} = ${accountId} and ${segmentMembers.segmentId} = ${segmentId})`
  if (objectType === 'contact') {
    const where = and(eq(contacts.accountId, accountId), isNull(contacts.deletedAt), sql`${contacts.id} ${inSegment}`)
    const [rows, [{ n }]] = await Promise.all([
      tx
        .select({ id: contacts.id, label: personLabel, detail: sql<string | null>`coalesce(${contacts.email}, ${contacts.phone})` })
        .from(contacts)
        .where(where)
        .orderBy(asc(personLabel))
        .limit(limit),
      tx.select({ n: count() }).from(contacts).where(where),
    ])
    return { rows, total: n }
  }
  const where = and(eq(companies.accountId, accountId), isNull(companies.deletedAt), sql`${companies.id} ${inSegment}`)
  const [rows, [{ n }]] = await Promise.all([
    tx
      .select({ id: companies.id, label: companies.name, detail: companies.vatNumber })
      .from(companies)
      .where(where)
      .orderBy(asc(companies.name))
      .limit(limit),
    tx.select({ n: count() }).from(companies).where(where),
  ])
  return { rows, total: n }
}

/**
 * People (name, email, phone) or companies (name, partita IVA) already in the CRM and not yet in the static
 * segment, for "Aggiungi". Nothing is created from here.
 */
export async function segmentCandidates(tx: Tx, accountId: string, segmentId: string, objectType: ObjectType, q: string): Promise<MemberRow[]> {
  const text = q.trim().toLowerCase()
  if (text.length < 2) return []
  const like = `%${text.replace(/[\\%_]/g, m => `\\${m}`)}%`
  const notIn = sql`not in (select ${segmentMembers.entityId} from ${segmentMembers} where ${segmentMembers.accountId} = ${accountId} and ${segmentMembers.segmentId} = ${segmentId})`
  const digits = text.replace(/\D/g, '')
  if (objectType === 'contact') {
    return tx
      .select({ id: contacts.id, label: personLabel, detail: sql<string | null>`coalesce(${contacts.email}, ${contacts.phone})` })
      .from(contacts)
      .where(
        and(
          eq(contacts.accountId, accountId),
          isNull(contacts.deletedAt),
          sql`${contacts.id} ${notIn}`,
          sql`(lower(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})) like ${like} or lower(${contacts.email}) like ${like}${digits.length >= 4 ? sql` or ${contacts.phone} like ${`%${digits}%`}` : sql``})`,
        ),
      )
      .orderBy(asc(personLabel))
      .limit(20)
  }
  return tx
    .select({ id: companies.id, label: companies.name, detail: companies.vatNumber })
    .from(companies)
    .where(
      and(
        eq(companies.accountId, accountId),
        isNull(companies.deletedAt),
        sql`${companies.id} ${notIn}`,
        sql`(lower(${companies.name}) like ${like} or lower(coalesce(${companies.vatNumber}, '')) like ${like})`,
      ),
    )
    .orderBy(asc(companies.name))
    .limit(20)
}
