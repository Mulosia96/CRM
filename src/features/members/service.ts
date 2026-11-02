import 'server-only'
import { and, eq, sql } from 'drizzle-orm'
import { authUsers } from 'drizzle-orm/supabase'
import { createClient } from '@supabase/supabase-js'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { memberships, roles } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { recordAudit } from '@/features/audit/record'
import { requirePermission, type Role } from './permissions'

/** The two choices of the users page until stage 3 Task 7 brings every role there. */
export type MemberRole = 'owner' | 'collaborator'

async function roleIdOf(accountId: string, role: MemberRole): Promise<string> {
  const [r] = await adminDb
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.accountId, accountId), eq(roles.preset, role === 'owner' ? 'titolare' : 'collaboratore')))
  return r.id
}

export type MemberCtx = { userId: string; accountId: string; role: Role }

export type Member = { userId: string; email: string; role: MemberRole; isMe: boolean }

export async function listMembers(ctx: MemberCtx): Promise<Member[]> {
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .select({ userId: memberships.userId, preset: roles.preset })
      .from(memberships)
      .innerJoin(roles, eq(roles.id, memberships.roleId))
      .where(eq(memberships.accountId, ctx.accountId)),
  )
  if (rows.length === 0) return []
  // auth.users is not readable by members: emails are looked up with the system connection.
  const emails = await adminDb
    .select({ id: authUsers.id, email: authUsers.email })
    .from(authUsers)
    .where(sql`${authUsers.id} in ${rows.map(r => r.userId)}`)
  const byId = new Map(emails.map(e => [e.id, e.email ?? '']))
  return rows.map(r => ({ userId: r.userId, email: byId.get(r.userId) ?? '', role: r.preset === 'titolare' ? 'owner' : 'collaborator', isMe: r.userId === ctx.userId }))
}

async function ownerCount(ctx: MemberCtx): Promise<number> {
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .innerJoin(roles, eq(roles.id, memberships.roleId))
      .where(and(eq(memberships.accountId, ctx.accountId), eq(roles.preset, 'titolare'))),
  )
  return rows.length
}

async function isOwner(ctx: MemberCtx, userId: string): Promise<boolean> {
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .select({ preset: roles.preset })
      .from(memberships)
      .innerJoin(roles, eq(roles.id, memberships.roleId))
      .where(and(eq(memberships.accountId, ctx.accountId), eq(memberships.userId, userId))),
  )
  return rows[0]?.preset === 'titolare'
}

/**
 * Adds a person to the account. Existing users get the membership directly;
 * new addresses get a Supabase invitation email first.
 */
export async function addMember(ctx: MemberCtx, email: string, role: MemberRole): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'manage_members')
  if (denied) return denied
  const address = email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return fail('Scrivi un indirizzo email valido', 'invalid')

  let [user] = await adminDb.select({ id: authUsers.id }).from(authUsers).where(eq(authUsers.email, address))
  if (!user) {
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '')
    // The email template links to /auth/confirm; redirectTo is the fallback for templates that use it.
    const { data, error } = await admin.auth.admin.inviteUserByEmail(address, site ? { redirectTo: `${site}/password/nuova` } : undefined)
    if (error || !data.user) return fail('Non è stato possibile mandare l’invito. Riprova tra poco.')
    user = { id: data.user.id }
  }

  const inserted = await withUserDb(ctx.userId, async tx => {
    const roleId = await roleIdOf(ctx.accountId, role)
    const rows = await tx.insert(memberships).values({ accountId: ctx.accountId, userId: user.id, roleId }).onConflictDoNothing().returning()
    if (rows.length > 0) {
      await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'member_invited', details: { email: address, role } })
    }
    return rows
  })
  if (inserted.length === 0) return fail('Questa persona fa già parte dell’attività', 'conflict')
  return ok(null)
}

export async function changeMemberRoleFor(ctx: MemberCtx, userId: string, role: MemberRole): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'manage_members')
  if (denied) return denied
  if (role === 'collaborator' && (await isOwner(ctx, userId)) && (await ownerCount(ctx)) <= 1) {
    return fail('Serve almeno un titolare: nomina prima un altro titolare', 'conflict')
  }
  const roleId = await roleIdOf(ctx.accountId, role)
  await withUserDb(ctx.userId, async tx => {
    await tx
      .update(memberships)
      .set({ roleId })
      .where(and(eq(memberships.accountId, ctx.accountId), eq(memberships.userId, userId)))
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'member_role_changed', details: { userId, role } })
  })
  return ok(null)
}

export async function removeMemberFor(ctx: MemberCtx, userId: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'manage_members')
  if (denied) return denied
  if ((await isOwner(ctx, userId)) && (await ownerCount(ctx)) <= 1) {
    return fail('Non puoi togliere l’unico titolare dell’attività', 'conflict')
  }
  await withUserDb(ctx.userId, async tx => {
    await tx.delete(memberships).where(and(eq(memberships.accountId, ctx.accountId), eq(memberships.userId, userId)))
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'member_removed', details: { userId } })
  })
  return ok(null)
}
