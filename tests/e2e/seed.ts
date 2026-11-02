// Test data for browser tests. Self-contained on purpose: Playwright does not
// resolve the app's '@/...' alias nor the 'server-only' guard.
import { createHash, randomBytes, randomUUID } from 'node:crypto'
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

export async function createAccount(userId: string, name: string, role: Preset = 'titolare'): Promise<{ accountId: string }> {
  const modules = { loyalty: true, orders: true, sales: true, campaigns: true, events: true }
  const [row] = await db()`insert into public.accounts (name, modules) values (${name}, ${db().json(modules)}) returning id`
  await addMembership(row.id, userId, role)
  return { accountId: row.id }
}

/** Ready-made roles (created by the database with each account). */
export type Preset = 'titolare' | 'responsabile' | 'collaboratore' | 'cassa' | 'marketing' | 'sola_lettura'

export async function addMembership(accountId: string, userId: string, role: Preset) {
  await db()`
    insert into public.memberships (account_id, user_id, role_id)
    select ${accountId}, ${userId}, r.id from public.roles r where r.account_id = ${accountId} and r.preset = ${role}`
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

export async function addOrder(
  accountId: string,
  o: { contactId?: string; totalCents: number; status?: 'pending' | 'completed'; daysAgo?: number },
): Promise<string> {
  const [row] = await db()`
    insert into public.orders (account_id, contact_id, channel, status, total_cents, paid_cents, ordered_at, completed_at)
    values (${accountId}, ${o.contactId ?? null}, 'banco', ${o.status ?? 'completed'}, ${o.totalCents}, ${o.totalCents},
      now() - make_interval(days => ${o.daysAgo ?? 0}), now() - make_interval(days => ${o.daysAgo ?? 0}))
    returning id`
  return row.id
}

/** A site key for the account (same format as the app's): returns the full key. */
export async function addSiteKey(accountId: string, opts: { revoked?: boolean } = {}): Promise<string> {
  const key = 'crm_site_' + randomBytes(32).toString('base64url')
  const hash = createHash('sha256').update(key).digest('hex')
  await db()`
    insert into public.site_keys (account_id, name, prefix, key_hash, revoked_at)
    values (${accountId}, 'Sito di prova', ${key.slice(0, 12)}, ${hash}, ${opts.revoked ? new Date() : null})`
  return key
}

export async function enrollContact(accountId: string, contactId: string): Promise<void> {
  await db()`insert into public.loyalty_cards (contact_id, account_id, enrolled_via) values (${contactId}, ${accountId}, 'cassa')`
}

export async function setModules(accountId: string, modules: Partial<Record<'loyalty' | 'orders' | 'sales' | 'campaigns' | 'events', boolean>>) {
  await db()`update public.accounts set modules = modules || ${db().json(modules)} where id = ${accountId}`
}

/** Loyalty rules (merged over the defaults by the app). */
export async function setProgram(accountId: string, settings: Record<string, unknown>) {
  await db()`
    insert into public.loyalty_programs (account_id, settings) values (${accountId}, ${db().json(settings as never)})
    on conflict (account_id) do update set settings = excluded.settings`
}

export async function setCardBirthday(contactId: string, b: { day: number; month: number; setDaysAgo: number }) {
  await db()`
    update public.loyalty_cards set birthday_day = ${b.day}, birthday_month = ${b.month},
      birthday_set_at = now() - make_interval(days => ${b.setDaysAgo})
    where contact_id = ${contactId}`
}

/** The theme saved in the person's profile (read by the app on every page). */
export async function setTheme(userId: string, theme: 'dark' | 'light' | 'system') {
  await db()`
    insert into public.user_preferences (user_id, theme) values (${userId}, ${theme})
    on conflict (user_id) do update set theme = excluded.theme`
}
