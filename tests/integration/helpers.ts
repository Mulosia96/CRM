import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { accounts, memberships } from '@/db/schema'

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
  await adminDb.insert(memberships).values({ accountId: account.id, userId, role: 'owner' })
  return { accountId: account.id }
}

/** Empties every application table and removes test users. */
export async function resetDb(): Promise<void> {
  const tables = await adminDb.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public'`,
  )
  if (tables.length > 0) {
    const list = tables.map(t => `public."${t.tablename}"`).join(', ')
    await adminDb.execute(sql.raw(`truncate ${list} cascade`))
  }
  await adminDb.execute(sql`delete from auth.users where email like ${'%@' + TEST_EMAIL_DOMAIN}`)
}
