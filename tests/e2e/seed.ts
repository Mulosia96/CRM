// Test data for browser tests. Self-contained on purpose: Playwright does not
// resolve the app's '@/...' alias nor the 'server-only' guard.
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import postgres from 'postgres'
import { config as loadEnv } from 'dotenv'

loadEnv({ path: '.env.local' })

export const TEST_PASSWORD = 'Password-di-prova-1'

let sqlClient: ReturnType<typeof postgres> | undefined
export function db() {
  sqlClient ??= postgres(process.env.DATABASE_URL!, { prepare: false, max: 2 })
  return sqlClient
}

export async function createUser(): Promise<{ userId: string; email: string }> {
  const email = `e2e-${randomUUID()}@test.local`
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await admin.auth.admin.createUser({ email, password: TEST_PASSWORD, email_confirm: true })
  if (error || !data.user) throw error ?? new Error('createUser failed')
  return { userId: data.user.id, email }
}

export async function createAccount(
  userId: string,
  name: string,
  role: 'owner' | 'collaborator' = 'owner',
): Promise<{ accountId: string }> {
  const modules = { loyalty: true, orders: true, sales: true, campaigns: true, events: true }
  const [row] = await db()`insert into public.accounts (name, modules) values (${name}, ${db().json(modules)}) returning id`
  await db()`insert into public.memberships (account_id, user_id, role) values (${row.id}, ${userId}, ${role})`
  return { accountId: row.id }
}

export async function addMembership(accountId: string, userId: string, role: 'owner' | 'collaborator') {
  await db()`insert into public.memberships (account_id, user_id, role) values (${accountId}, ${userId}, ${role})`
}

export async function addContact(accountId: string, c: { firstName: string; phone?: string; city?: string }): Promise<string> {
  const address = c.city ? { city: c.city } : {}
  const [row] = await db()`
    insert into public.contacts (account_id, first_name, phone, address)
    values (${accountId}, ${c.firstName}, ${c.phone ?? null}, ${db().json(address)})
    returning id`
  return row.id
}

export async function addTag(accountId: string, name: string, contactIds: string[] = []): Promise<string> {
  const [tag] = await db()`insert into public.tags (account_id, name, color) values (${accountId}, ${name}, 'amber') returning id`
  for (const id of contactIds) {
    await db()`insert into public.entity_tags (account_id, tag_id, entity_type, entity_id) values (${accountId}, ${tag.id}, 'contact', ${id})`
  }
  return tag.id
}

export async function addReward(accountId: string, name: string, cost: number): Promise<string> {
  const [row] = await db()`insert into public.loyalty_rewards (account_id, name, cost) values (${accountId}, ${name}, ${cost}) returning id`
  return row.id
}

export async function addOrder(accountId: string, o: { contactId?: string; totalCents: number; status?: 'pending' | 'completed' }): Promise<string> {
  const [row] = await db()`
    insert into public.orders (account_id, contact_id, channel, status, total_cents, paid_cents, ordered_at, completed_at)
    values (${accountId}, ${o.contactId ?? null}, 'banco', ${o.status ?? 'completed'}, ${o.totalCents}, ${o.totalCents}, now(), now())
    returning id`
  return row.id
}
