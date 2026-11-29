import 'server-only'
import { and, asc, desc, eq, gt, isNull, sql } from 'drizzle-orm'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { withUserDb } from '@/db/client'
import { accounts, memberships, roles, supportGrants, type Modules } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { createSupabaseServerClient } from '@/lib/supabase/server'

import { cleanPermissions, supportGrant, type PresetKey, type RoleGrant as Role } from '@/features/members/permissions'

export type { Role }
export type { Modules }

export type AppContext = {
  userId: string
  email: string
  account: { id: string; name: string; modules: Modules }
  role: Role
  accounts: { id: string; name: string }[]
}

export const ACCOUNT_COOKIE = 'crm_account'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The account to work in: the requested one if the user belongs to it, else their oldest account. */
export async function resolveAccount(userId: string, requestedAccountId: string | null): Promise<{ accountId: string; role: Role } | null> {
  // Read at every request: a role changed by the owner counts from the next page the person opens.
  const rows = await withUserDb(userId, tx =>
    tx
      .select({
        accountId: memberships.accountId,
        roleId: roles.id,
        name: roles.name,
        preset: roles.preset,
        permissions: roles.permissions,
        writable: sql<boolean>`public.account_writable(${accounts.id})`,
      })
      .from(memberships)
      .innerJoin(accounts, eq(accounts.id, memberships.accountId))
      .innerJoin(roles, eq(roles.id, memberships.roleId))
      .where(eq(memberships.userId, userId))
      .orderBy(asc(accounts.createdAt)),
  )
  const wanted = requestedAccountId && UUID.test(requestedAccountId) ? requestedAccountId : null
  // A platform admin let in by the owner (plan tappa 8, Task 8) works there as "Assistenza", only when asked for.
  if (wanted && !rows.some(r => r.accountId === wanted)) {
    const [s] = await withUserDb(userId, tx =>
      tx
        .select({ until: supportGrants.expiresAt, writable: sql<boolean>`public.account_writable(${supportGrants.accountId})` })
        .from(supportGrants)
        .where(
          and(
            eq(supportGrants.accountId, wanted),
            sql`${supportGrants.accountId} in (select public.support_account_ids())`,
            isNull(supportGrants.revokedAt),
            gt(supportGrants.expiresAt, sql`now()`),
          ),
        )
        .orderBy(desc(supportGrants.expiresAt))
        .limit(1),
    )
    if (s) return { accountId: wanted, role: supportGrant(s.until, !s.writable) }
  }
  if (rows.length === 0) return null
  const requested = wanted ? rows.find(r => r.accountId === wanted) : undefined
  const r = requested ?? rows[0]
  const preset = (r.preset as PresetKey | null) ?? null
  return {
    accountId: r.accountId,
    role: { roleId: r.roleId, name: r.name, preset, owner: preset === 'titolare', permissions: cleanPermissions(r.permissions), readOnly: !r.writable },
  }
}

export async function checkSwitchAccount(userId: string, accountId: string): Promise<ActionResult<null>> {
  if (!UUID.test(accountId)) return fail('Attività non trovata', 'forbidden')
  const found = await withUserDb(userId, tx =>
    tx
      .select({ accountId: memberships.accountId })
      .from(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.accountId, accountId))),
  )
  if (found.length > 0) return ok(null)
  const support = await withUserDb(userId, tx => tx.execute(sql`select 1 from public.support_account_ids() s where s = ${accountId}::uuid`))
  return (support as unknown as unknown[]).length > 0 ? ok(null) : fail('Non fai parte di questa attività', 'forbidden')
}

/** Signed-in user, verified with Supabase Auth (never trusted from the cookie alone). */
export async function getAuthUser(): Promise<{ id: string; email: string } | null> {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user ? { id: user.id, email: user.email ?? '' } : null
}

export async function getUserId(): Promise<string | null> {
  return (await getAuthUser())?.id ?? null
}

export async function getAppContext(): Promise<AppContext> {
  const user = await getAuthUser()
  if (!user) redirect('/accedi')
  const userId = user.id

  const cookieStore = await cookies()
  const resolved = await resolveAccount(userId, cookieStore.get(ACCOUNT_COOKIE)?.value ?? null)
  if (!resolved) redirect('/benvenuto')

  const all = await withUserDb(userId, tx =>
    tx.select({ id: accounts.id, name: accounts.name, modules: accounts.modules }).from(accounts).orderBy(asc(accounts.createdAt)),
  )
  const current = all.find(a => a.id === resolved.accountId)!
  if (resolved.role.support) await withUserDb(userId, tx => tx.execute(sql`select public.support_enter(${resolved.accountId}::uuid)`))
  return {
    userId,
    email: user.email,
    account: current,
    role: resolved.role,
    accounts: all.map(({ id, name }) => ({ id, name })),
  }
}

export async function setAccountCookie(accountId: string): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.set(ACCOUNT_COOKIE, accountId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  })
}
