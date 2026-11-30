import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { legalAcceptances, subscriptions } from '@/db/schema'
import { createOnboardedAccount } from '@/features/accounts/onboarding'
import { acceptedAtSignUp, acceptLegalFor, missingAcceptances } from '@/features/legal/acceptance'
import { grantFor } from '@/features/members/permissions'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let accountId: string
let ownerId: string

beforeEach(async () => {
  await resetDb()
  ownerId = (await createTestUser()).userId
  accountId = (await createTestAccount(ownerId)).accountId
})

const owner = () => ({ userId: ownerId, accountId, role: grantFor('titolare') })
const missing = () => withUserDb(ownerId, tx => missingAcceptances(tx, accountId))

describe('terms and data agreement', () => {
  test('the owner accepts the current versions once, also in read-only, and it is in the activity log', async () => {
    expect(await missing()).toEqual(['terms', 'dpa'])
    await adminDb.update(subscriptions).set({ status: 'read_only' }).where(eq(subscriptions.accountId, accountId))
    expect(await acceptLegalFor(owner())).toEqual({ ok: true, data: null })
    expect(await missing()).toEqual([])
    await acceptLegalFor(owner())
    expect(await adminDb.select().from(legalAcceptances).where(eq(legalAcceptances.accountId, accountId))).toHaveLength(2)
  })

  test('only the owner accepts, and only for themselves', async () => {
    const staff = (await createTestUser()).userId
    await memberWithRole(accountId, staff, 'responsabile')
    expect(await acceptLegalFor({ userId: staff, accountId, role: grantFor('responsabile') })).toMatchObject({ ok: false })
    await expect(withUserDb(staff, tx => tx.insert(legalAcceptances).values({ accountId, userId: staff, document: 'terms', version: '1' }))).rejects.toThrow()
  })

  test('what was accepted at sign up is recorded with the new account, and the trial starts', async () => {
    const me = (await createTestUser()).userId
    const legal = acceptedAtSignUp({ legal: { terms: '1', dpa: '2', at: '2026-11-29T10:00:00.000Z' } })
    expect(legal?.docs).toEqual(['terms', 'dpa'])
    const r = await createOnboardedAccount(me, { businessName: 'Bottega Sanna', businessType: '', sellsTo: 'people', wantsLoyalty: true }, legal)
    if (!r.ok) throw new Error(r.error)
    expect(await withUserDb(me, tx => missingAcceptances(tx, r.data.accountId))).toEqual([])
    const [s] = await adminDb.select().from(subscriptions).where(eq(subscriptions.accountId, r.data.accountId))
    expect(s).toMatchObject({ planKey: 'pro', status: 'trialing' })
    expect(acceptedAtSignUp({ legal: { terms: '0' } })).toBeNull()
    expect(acceptedAtSignUp(null)).toBeNull()
  })
})
