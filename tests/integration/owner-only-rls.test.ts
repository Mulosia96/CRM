import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { forms, loyaltyPrograms, loyaltyRewards, siteKeys } from '@/db/schema'
import { createRewardFor } from '@/features/loyalty/service'
import { createFormFor } from '@/features/sites/forms'
import { createSiteKeyFor, revokeSiteKeyFor } from '@/features/sites/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb, memberWithRole } from './helpers'

// The app checks "owner only" for these tables; the database must refuse the same writes
// from a collaborator who talks to it directly (for example through the Data API).
let owner: ServiceCtx
let collab: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  const c = await createTestUser()
  const { accountId } = await createTestAccount(o.userId)
  await memberWithRole(accountId, c.userId, 'collaboratore')
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  collab = { userId: c.userId, accountId, role: grantFor('collaboratore') }
})

const asCollab = <T>(fn: Parameters<typeof withUserDb<T>>[1]) => withUserDb(collab.userId, fn)

describe('owner-only tables at database level', () => {
  test('a collaborator cannot insert a site key nor un-revoke one', async () => {
    await expect(
      asCollab(tx => tx.insert(siteKeys).values({ accountId: collab.accountId, name: 'x', prefix: 'crm_site_abc', keyHash: 'h'.repeat(64) })),
    ).rejects.toThrow()
    const k = await createSiteKeyFor(owner, 'Sito')
    if (!k.ok) throw new Error(k.error)
    await revokeSiteKeyFor(owner, k.data.id)
    await asCollab(tx => tx.update(siteKeys).set({ revokedAt: null }).where(eq(siteKeys.id, k.data.id)))
    const [row] = await adminDb.select().from(siteKeys).where(eq(siteKeys.id, k.data.id))
    expect(row.revokedAt).not.toBeNull()
    // members still see the keys (the page lists them)
    expect(await asCollab(tx => tx.select().from(siteKeys))).toHaveLength(1)
  })

  test('a collaborator cannot change rewards, rules or forms', async () => {
    const r = await createRewardFor(owner, { name: 'Bibita', cost: 15 })
    const f = await createFormFor(owner, { name: 'Contatti', items: [{ key: 'email', label: 'Email', required: false }], privacyUrl: 'https://pizzeria.example/privacy' })
    if (!r.ok || !f.ok) throw new Error('setup')
    await expect(asCollab(tx => tx.insert(loyaltyRewards).values({ accountId: collab.accountId, name: 'Gratis', cost: 1 }))).rejects.toThrow()
    await asCollab(tx => tx.update(loyaltyRewards).set({ cost: 1 }).where(eq(loyaltyRewards.id, r.data.id)))
    expect((await adminDb.select().from(loyaltyRewards).where(eq(loyaltyRewards.id, r.data.id)))[0].cost).toBe(15)
    await expect(asCollab(tx => tx.insert(loyaltyPrograms).values({ accountId: collab.accountId, settings: { pointsPerEuro: 100 } }))).rejects.toThrow()
    await asCollab(tx => tx.update(forms).set({ active: false }).where(eq(forms.id, f.data.id)))
    expect((await adminDb.select().from(forms).where(eq(forms.id, f.data.id)))[0].active).toBe(true)
    expect(await asCollab(tx => tx.select().from(loyaltyRewards))).toHaveLength(1)
  })
})
