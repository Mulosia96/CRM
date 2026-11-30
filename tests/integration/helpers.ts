import { nextWindowStart } from '@/lib/rome-time'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { and, eq } from 'drizzle-orm'
import { accounts, memberships, roles } from '@/db/schema'
import type { PresetKey } from '@/features/members/permissions'

export const TEST_PASSWORD = 'Password-di-prova-1'
const TEST_EMAIL_DOMAIN = 'test.local'

function supabaseAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export async function createTestUser(email?: string): Promise<{ userId: string; email: string }> {
  const address = email ?? `utente-${randomUUID()}@${TEST_EMAIL_DOMAIN}`
  const { data, error } = await supabaseAdmin().auth.admin.createUser({
    email: address,
    password: TEST_PASSWORD,
    email_confirm: true,
  })
  if (error || !data.user) throw error ?? new Error('createUser failed')
  return { userId: data.user.id, email: address }
}

export async function createTestAccount(userId: string, name = 'Attività di prova'): Promise<{ accountId: string }> {
  const [account] = await adminDb
    .insert(accounts)
    .values({
      name,
      modules: { loyalty: true, orders: true, sales: true, campaigns: true, events: true },
    })
    .returning({ id: accounts.id })
  await memberWithRole(account.id, userId, 'titolare')
  return { accountId: account.id }
}

/** Adds a user to an account with one of the ready-made roles (created by the database with the account). */
export async function memberWithRole(accountId: string, userId: string, preset: PresetKey): Promise<void> {
  const [role] = await adminDb
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.accountId, accountId), eq(roles.preset, preset)))
  await adminDb.insert(memberships).values({ accountId, userId, roleId: role.id })
}

/** Empties every application table (not the fixed list of Italian provinces) and removes test users. */
export async function resetDb(): Promise<void> {
  const tables = await adminDb.execute<{ tablename: string }>(sql`select tablename from pg_tables where schemaname = 'public' and tablename not like 'italy_%' and tablename <> 'plans'`)
  if (tables.length > 0) {
    const list = tables.map(t => `public."${t.tablename}"`).join(', ')
    await adminDb.execute(sql.raw(`truncate ${list} cascade`))
  }
  await adminDb.execute(sql`delete from auth.users where email like ${'%@' + TEST_EMAIL_DOMAIN}`)
}

/**
 * A moment inside the default window of the promotional emails (8–21 Rome), not before `d`: the queue tests that
 * are not about the window run at any hour of the day.
 */
export function inSendWindow(d = new Date()): Date {
  return nextWindowStart(d, 8, 21) ?? d
}

/** A valid Italian partita IVA (11 digits with the right check digit), different for each n: companies need one (tappa 10). */
export function testVat(n: number): string {
  const ten = String(1_000_000_000 + (n % 8_999_999_999)).padStart(10, '0').slice(-10)
  let sum = 0
  for (let i = 0; i < 10; i++) {
    let d = Number(ten[i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return `${ten}${(10 - (sum % 10)) % 10}`
}
