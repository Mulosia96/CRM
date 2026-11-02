import 'server-only'
import { and, asc, count, eq } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { memberships, roles } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { cleanPermissions, requireOwner, type PermissionSet, type PresetKey } from './permissions'

export type RoleRow = { id: string; name: string; preset: PresetKey | null; permissions: PermissionSet; members: number }

/** Roles of the account, ready-made first (in the order of the plan), then the owner's own by name. */
export async function listRoles(tx: Tx, accountId: string): Promise<RoleRow[]> {
  const rows = await tx
    .select({ id: roles.id, name: roles.name, preset: roles.preset, permissions: roles.permissions, members: count(memberships.userId) })
    .from(roles)
    .leftJoin(memberships, eq(memberships.roleId, roles.id))
    .where(eq(roles.accountId, accountId))
    .groupBy(roles.id)
    .orderBy(asc(roles.createdAt), asc(roles.name))
  const ORDER: PresetKey[] = ['titolare', 'responsabile', 'collaboratore', 'cassa', 'marketing', 'sola_lettura']
  const rank = (r: { preset: string | null }) => (r.preset ? ORDER.indexOf(r.preset as PresetKey) : ORDER.length)
  return rows
    .map(r => ({ ...r, preset: (r.preset as PresetKey | null) ?? null, permissions: cleanPermissions(r.permissions) }))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'it'))
}

const roleInput = z.object({ name: z.string().trim().min(1, 'Dai un nome al ruolo').max(60), permissions: z.unknown() })

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } }
  return err?.code === '23505' || err?.cause?.code === '23505'
}

async function roleOf(tx: Tx, accountId: string, id: string) {
  const [r] = await tx
    .select({ id: roles.id, name: roles.name, preset: roles.preset, permissions: roles.permissions })
    .from(roles)
    .where(and(eq(roles.accountId, accountId), eq(roles.id, id)))
  return r ?? null
}

const NAME_TAKEN = 'Esiste già un ruolo con questo nome'

export async function createRoleFor(
  ctx: ServiceCtx,
  input: { name: string; permissions: PermissionSet; from?: string },
): Promise<ActionResult<{ id: string }>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  const parsed = roleInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Ruolo non valido', 'invalid')
  try {
    return await withUserDb(ctx.userId, async tx => {
      let permissions = cleanPermissions(parsed.data.permissions)
      if (input.from) {
        const base = await roleOf(tx, ctx.accountId, input.from)
        if (!base) return fail('Ruolo di partenza non trovato', 'not_found')
        permissions = cleanPermissions(base.permissions)
      }
      const [row] = await tx.insert(roles).values({ accountId: ctx.accountId, name: parsed.data.name, permissions }).returning({ id: roles.id })
      await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'role_created', details: { name: parsed.data.name, permissions } })
      return ok({ id: row.id })
    })
  } catch (e) {
    if (isUniqueViolation(e)) return fail(NAME_TAKEN, 'conflict')
    throw e
  }
}

export async function updateRoleFor(ctx: ServiceCtx, id: string, input: { name: string; permissions: PermissionSet }): Promise<ActionResult<null>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  const parsed = roleInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Ruolo non valido', 'invalid')
  try {
    return await withUserDb(ctx.userId, async tx => {
      const current = await roleOf(tx, ctx.accountId, id)
      if (!current) return fail('Ruolo non trovato', 'not_found')
      if (current.preset === 'titolare') return fail('Il ruolo Titolare non si modifica', 'forbidden')
      const permissions = cleanPermissions(parsed.data.permissions)
      await tx.update(roles).set({ name: parsed.data.name, permissions }).where(eq(roles.id, id))
      await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'role_updated', details: { name: parsed.data.name, permissions } })
      return ok(null)
    })
  } catch (e) {
    if (isUniqueViolation(e)) return fail(NAME_TAKEN, 'conflict')
    throw e
  }
}

export async function deleteRoleFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const current = await roleOf(tx, ctx.accountId, id)
    if (!current) return fail('Ruolo non trovato', 'not_found')
    if (current.preset === 'titolare') return fail('Il ruolo Titolare non si cancella', 'forbidden')
    const [{ n }] = await tx.select({ n: count() }).from(memberships).where(eq(memberships.roleId, id))
    if (n > 0) return fail(`Prima assegna un altro ruolo ${n === 1 ? 'alla persona che lo ha' : `alle ${n} persone che lo hanno`}`, 'conflict')
    await tx.delete(roles).where(eq(roles.id, id))
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'role_deleted', details: { name: current.name } })
    return ok(null)
  })
}

/** Owners of the account: those whose role is the ready-made Titolare. */
export async function ownerCount(tx: Tx, accountId: string): Promise<number> {
  const [{ n }] = await tx
    .select({ n: count() })
    .from(memberships)
    .innerJoin(roles, eq(roles.id, memberships.roleId))
    .where(and(eq(memberships.accountId, accountId), eq(roles.preset, 'titolare')))
  return n
}

export async function setMemberRoleFor(ctx: ServiceCtx, userId: string, roleId: string): Promise<ActionResult<null>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const target = await roleOf(tx, ctx.accountId, roleId)
    if (!target) return fail('Ruolo non trovato', 'not_found')
    const [current] = await tx
      .select({ preset: roles.preset })
      .from(memberships)
      .innerJoin(roles, eq(roles.id, memberships.roleId))
      .where(and(eq(memberships.accountId, ctx.accountId), eq(memberships.userId, userId)))
    if (!current) return fail('Questa persona non fa parte dell’attività', 'not_found')
    if (current.preset === 'titolare' && target.preset !== 'titolare' && (await ownerCount(tx, ctx.accountId)) <= 1) {
      return fail('Serve almeno un titolare: nomina prima un altro titolare', 'conflict')
    }
    await tx
      .update(memberships)
      .set({ roleId })
      .where(and(eq(memberships.accountId, ctx.accountId), eq(memberships.userId, userId)))
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'member_role_changed', details: { userId, role: target.name } })
    return ok(null)
  })
}
