import { beforeEach, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { accounts, memberships } from '@/db/schema'
import { createOnboardedAccount } from '@/features/accounts/onboarding'
import { createTestUser, resetDb } from './helpers'

beforeEach(resetDb)

test('onboarding creates account with modules and caller as owner', async () => {
  const u = await createTestUser()
  const r = await createOnboardedAccount(u.userId, { businessName: 'Scrok', businessType: 'pizzeria', sellsTo: 'people', wantsLoyalty: true })
  if (!r.ok) throw new Error(r.error)
  const [acc] = await adminDb.select().from(accounts).where(eq(accounts.id, r.data.accountId))
  expect(acc).toMatchObject({ name: 'Scrok', businessType: 'pizzeria', sellsTo: 'people', modules: { loyalty: true, sales: false } })
  const [m] = await adminDb.select().from(memberships).where(eq(memberships.accountId, acc.id))
  expect(m).toMatchObject({ userId: u.userId, role: 'owner' })
})

test('onboarding rejects an empty business name', async () => {
  const u = await createTestUser()
  const r = await createOnboardedAccount(u.userId, { businessName: '  ', businessType: '', sellsTo: 'both', wantsLoyalty: false })
  expect(r).toMatchObject({ ok: false, code: 'invalid' })
})
