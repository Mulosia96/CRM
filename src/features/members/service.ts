import 'server-only'
import { checkLimit } from '@/features/billing/limits'
import { and, eq, sql } from 'drizzle-orm'
import { authUsers } from 'drizzle-orm/supabase'
import { createClient } from '@supabase/supabase-js'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { memberships, roles } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { recordAudit } from '@/features/audit/record'
import { requireOwner, type RoleGrant } from './permissions'
import { ownerCount } from './roles'

export type MemberCtx = { userId: string; accountId: string; role: RoleGrant }

export type Member = { userId: string; email: string; roleId: string; roleName: string; owner: boolean; isMe: boolean }

export async function listMembers(ctx: MemberCtx): Promise<Member[]> {
  const rows = await withUserDb(ctx.userId, tx =>
    tx
      .select({ userId: memberships.userId, roleId: roles.id, roleName: roles.name, preset: roles.preset })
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
  return rows.map(r => ({
    userId: r.userId,
    email: byId.get(r.userId) ?? '',
    roleId: r.roleId,
    roleName: r.roleName,
    owner: r.preset === 'titolare',
    isMe: r.userId === ctx.userId,
  }))
}

/**
 * Adds a person to the account with a role. Existing users get the membership directly;
 * new addresses get a Supabase invitation email first.
 */
export async function addMember(ctx: MemberCtx, email: string, roleId: string): Promise<ActionResult<null>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  const address = email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return fail('Scrivi un indirizzo email valido', 'invalid')
  const [role] = await withUserDb(ctx.userId, tx =>
    tx
      .select({ id: roles.id, name: roles.name })
      .from(roles)
      .where(and(eq(roles.accountId, ctx.accountId), eq(roles.id, roleId))),
  )
  if (!role) return fail('Ruolo non trovato', 'not_found')
  const over = await checkLimit(ctx.accountId, 'users')
  if (over) return over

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
    const rows = await tx.insert(memberships).values({ accountId: ctx.accountId, userId: user.id, roleId }).onConflictDoNothing().returning()
    if (rows.length > 0) {
      await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'member_invited', details: { email: address, role: role.name } })
    }
    return rows
  })
  if (inserted.length === 0) return fail('Questa persona fa già parte dell’attività', 'conflict')
  return ok(null)
}

export async function removeMemberFor(ctx: MemberCtx, userId: string): Promise<ActionResult<null>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const [current] = await tx
      .select({ preset: roles.preset })
      .from(memberships)
      .innerJoin(roles, eq(roles.id, memberships.roleId))
      .where(and(eq(memberships.accountId, ctx.accountId), eq(memberships.userId, userId)))
    if (current?.preset === 'titolare' && (await ownerCount(tx, ctx.accountId)) <= 1) {
      return fail('Non puoi togliere l’unico titolare dell’attività', 'conflict')
    }
    await tx.delete(memberships).where(and(eq(memberships.accountId, ctx.accountId), eq(memberships.userId, userId)))
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'member_removed', details: { userId } })
    return ok(null)
  })
}
