import { sql } from 'drizzle-orm'
import { beforeAll, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { listAccounts } from '@/features/admin/service'
import { warnLimits } from '@/features/billing/daily'
import { checkLimit } from '@/features/billing/limits'
import { createTestAccount, createTestUser, resetDb } from './helpers'

// Speed of the plans (plan tappa 8, Task 14): Simone's panel with 500 accounts, the limit check on 25.000 contacts.

let big: string

beforeAll(async () => {
  await resetDb()
  const userId = (await createTestUser()).userId
  big = (await createTestAccount(userId, 'Grande')).accountId
  await adminDb.execute(sql`
    insert into public.contacts (account_id, first_name, last_name, email)
    select ${big}, 'Cliente', 'N' || g, 'c' || g || '@example.com' from generate_series(1, 25000) g`)
  await adminDb.execute(sql`insert into public.accounts (name) select 'Attività ' || g from generate_series(1, 499) g`)
  await adminDb.execute(sql`
    insert into public.memberships (account_id, user_id, role_id)
    select a.id, ${userId}, r.id from public.accounts a join public.roles r on r.account_id = a.id and r.preset = 'titolare'
    where a.id <> ${big}`)
  for (const t of ['accounts', 'contacts', 'memberships', 'subscriptions']) await adminDb.execute(sql.raw(`analyze public.${t}`))
}, 180_000)

async function timed<T>(fn: () => Promise<T>) {
  const started = performance.now()
  const r = await fn()
  return { r, ms: performance.now() - started }
}

describe('speed of the plans', () => {
  test('the panel lists 500 accounts with their usage in under 1 second', async () => {
    await listAccounts() // warm-up
    const { r, ms } = await timed(() => listAccounts())
    expect(r).toHaveLength(500)
    expect(r.find(a => a.id === big)?.contacts).toBe(25000)
    expect(ms).toBeLessThan(1000)
  })

  test('the limit check on an account with 25.000 contacts takes under 1 second', async () => {
    await checkLimit(big, 'contacts')
    const { r, ms } = await timed(() => checkLimit(big, 'contacts', 1))
    expect(r && !r.ok && r.code).toBe('limit_reached') // Pro trial: 25.000 is the limit
    expect(ms).toBeLessThan(1000)
  })

  test('the daily limit warnings go through 500 accounts in a few seconds', async () => {
    const { r, ms } = await timed(() => warnLimits(new Date()))
    expect(r).toBeGreaterThanOrEqual(1) // the big account is at 100% of its contacts
    expect(ms).toBeLessThan(5000)
  })
})
