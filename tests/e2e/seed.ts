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
  // The owner has already accepted the terms and the data agreement (otherwise every page asks first: plan tappa 8).
  await db()`insert into public.legal_acceptances (account_id, user_id, document, version) values (${row.id}, ${userId}, 'terms', '1'), (${row.id}, ${userId}, 'dpa', '2')`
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

export async function setModules(accountId: string, modules: Partial<Record<'loyalty' | 'orders' | 'sales' | 'campaigns' | 'events' | 'contracts' | 'growth', boolean>>) {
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

export async function addList(accountId: string, name: string): Promise<string> {
  const [row] = await db()`insert into public.mailing_lists (account_id, name) values (${accountId}, ${name}) returning id`
  return row.id
}

export async function subscribe(accountId: string, listId: string, contactId: string, status: 'subscribed' | 'pending' | 'unsubscribed' = 'subscribed') {
  await db()`
    insert into public.list_subscriptions (account_id, list_id, contact_id, status, source, subscribed_at)
    values (${accountId}, ${listId}, ${contactId}, ${status}, 'manual', now())`
}

export async function grantEmailConsent(accountId: string, contactId: string) {
  await db()`
    insert into public.consents (account_id, contact_id, purpose, status, source, notice_text)
    values (${accountId}, ${contactId}, 'email_marketing', 'granted', 'Banco', 'Consenso di prova')`
}

/** A campaign already sent to one person through the given lists: returns the id of the email. */
export async function addSentCampaignEmail(accountId: string, contactId: string, email: string, lists: string[]): Promise<string> {
  const audience = { lists, segments: [], excludeLists: [], excludeSegments: [] }
  const [c] = await db()`
    insert into public.campaigns (account_id, name, subject, blocks, status, audience)
    values (${accountId}, 'Promo di prova', 'Offerta', '[]'::jsonb, 'sent', ${db().json(audience)}) returning id`
  const [m] = await db()`
    insert into public.email_messages (account_id, campaign_id, contact_id, to_email, kind, subject, status, sent_at)
    values (${accountId}, ${c.id}, ${contactId}, ${email}, 'campaign', 'Offerta', 'sent', now()) returning id`
  return m.id
}

export async function subscriptionStatus(listId: string, contactId: string): Promise<string | undefined> {
  const [row] = await db()`select status from public.list_subscriptions where list_id = ${listId} and contact_id = ${contactId}`
  return row?.status
}

/** A fixed segment of people (the static kind: who is in it is decided by hand). */
export async function addStaticSegment(accountId: string, name: string, contactIds: string[]): Promise<string> {
  const [s] = await db()`insert into public.segments (account_id, name, object_type, kind) values (${accountId}, ${name}, 'contact', 'static') returning id`
  for (const id of contactIds) await db()`insert into public.segment_members (segment_id, account_id, entity_id) values (${s.id}, ${accountId}, ${id})`
  return s.id
}

export async function addContactWithEmail(accountId: string, firstName: string, email: string): Promise<string> {
  const [row] = await db()`insert into public.contacts (account_id, first_name, email) values (${accountId}, ${firstName}, ${email}) returning id`
  return row.id
}

/** A sent campaign with what happened to each email (clicked, opened, bounced…). */
export async function addCampaignWithResults(
  accountId: string,
  name: string,
  recipients: { contactId: string; email: string; status?: 'delivered' | 'bounced'; opened?: boolean; clicked?: boolean }[],
): Promise<string> {
  const [c] = await db()`
    insert into public.campaigns (account_id, name, subject, blocks, status, sent_at)
    values (${accountId}, ${name}, 'Offerta', '[]'::jsonb, 'sent', now() - interval '2 days') returning id`
  for (const r of recipients) {
    const click = r.clicked ? new Date(Date.now() - 86_400_000).toISOString() : null
    const open = r.opened || r.clicked ? new Date(Date.now() - 86_400_000).toISOString() : null
    await db()`
      insert into public.email_messages (account_id, campaign_id, contact_id, to_email, kind, subject, status, sent_at, opened_at, first_click_at, last_click_at, clicks)
      values (${accountId}, ${c.id}, ${r.contactId}, ${r.email}, 'campaign', 'Offerta', ${r.status ?? 'delivered'}, now() - interval '2 days',
              ${open}::timestamptz, ${click}::timestamptz, ${click}::timestamptz, ${r.clicked ? 1 : 0})`
  }
  return c.id
}

/** The address replies go to ("Rispondi a" of the email style). */
export async function setReplyTo(accountId: string, replyTo: string) {
  await db()`insert into public.email_settings (account_id, reply_to) values (${accountId}, ${replyTo})
             on conflict (account_id) do update set reply_to = excluded.reply_to`
}

/** A draft campaign to a list, from blocks of the editor. */
export async function addDraftCampaign(accountId: string, name: string, lists: string[]): Promise<string> {
  const audience = { lists, segments: [], excludeLists: [], excludeSegments: [] }
  const blocks = [
    { id: 'logo', type: 'logo' },
    { id: 'h', type: 'heading', text: 'Le novità del mese', align: 'center' },
    { id: 't', type: 'text', html: '<p>Ciao {{nome}}, ecco le offerte.</p>', align: 'left' },
    { id: 'b', type: 'button', label: 'Scopri le offerte', href: 'https://example.com/offerte', align: 'center' },
    { id: 'footer', type: 'footer' },
  ]
  const [c] = await db()`
    insert into public.campaigns (account_id, name, subject, blocks, status, audience)
    values (${accountId}, ${name}, 'Le novità del mese', ${db().json(blocks)}, 'draft', ${db().json(audience)}) returning id`
  return c.id
}

/** A subscription waiting for confirmation, with the nonce of its link (the token is signed by the test). */
export async function addPendingSubscription(accountId: string, listId: string, contactId: string): Promise<{ id: string; nonce: string }> {
  const nonce = randomBytes(16).toString('base64url')
  const hash = createHash('sha256').update(nonce).digest('hex')
  const [s] = await db()`
    insert into public.list_subscriptions (account_id, list_id, contact_id, status, source, confirm_token_hash)
    values (${accountId}, ${listId}, ${contactId}, 'pending', 'form', ${hash}) returning id`
  return { id: s.id, nonce }
}

/** A role made by the business, with only the permissions given, and a person with it. */
export async function addMemberWithCustomRole(accountId: string, userId: string, name: string, permissions: Record<string, string[]>) {
  const [r] = await db()`insert into public.roles (account_id, name, permissions) values (${accountId}, ${name}, ${db().json(permissions)}) returning id`
  await db()`insert into public.memberships (account_id, user_id, role_id) values (${accountId}, ${userId}, ${r.id})`
}

/** The site of the business: the {{sito}} buttons of the ready-made templates point there. */
export async function setEmailWebsite(accountId: string, website: string) {
  await db()`insert into public.email_settings (account_id, website) values (${accountId}, ${website})
             on conflict (account_id) do update set website = excluded.website`
}

export async function addEvent(accountId: string, name: string): Promise<string> {
  const [e] =
    await db()`insert into public.events (account_id, name, type, starts_on, ends_on) values (${accountId}, ${name}, 'live', current_date, current_date + 2) returning id`
  return e.id
}

/** A draft automation "birthday" with one email (to look at its pages). */
export async function addBirthdayAutomation(accountId: string, name = 'Auguri'): Promise<{ id: string; emailId: string }> {
  const [a] = await db()`insert into public.automations (account_id, name, kind, trigger, steps)
    values (${accountId}, ${name}, 'trigger', ${db().json({ type: 'birthday', daysBefore: 0 })}, '[]'::jsonb) returning id`
  const [e] = await db()`insert into public.automation_emails (account_id, automation_id, name, subject, blocks)
    values (${accountId}, ${a.id}, 'Auguri', 'Tanti auguri da {{attivita}}', ${db().json([{ id: 'h', type: 'heading', text: 'Auguri!', align: 'left' }])}) returning id`
  await db()`update public.automations set steps = ${db().json([{ id: 'm1', type: 'email', emailId: e.id }])} where id = ${a.id}`
  return { id: a.id, emailId: e.id }
}

/** The birthday of a person (contact field). */
export async function setBirthDate(contactId: string, date: string) {
  await db()`update public.contacts set birth_date = ${date} where id = ${contactId}`
}

/** An automation switched on that starts by hand, with one wait (plan tappa 11, Task 4). */
export async function addManualAutomation(accountId: string, name = 'Richiamo'): Promise<string> {
  const [a] = await db()`insert into public.automations (account_id, name, kind, status, activated_at, trigger, steps)
    values (${accountId}, ${name}, 'trigger', 'active', now(), ${db().json({ type: 'manual' })}, ${db().json([{ id: 'w1', type: 'wait', days: 3 }])}) returning id`
  return a.id
}
