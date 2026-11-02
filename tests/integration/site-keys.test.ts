import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withSiteDb } from '@/db/client'
import { auditLog, contacts, memberships, siteKeys } from '@/db/schema'
import { createContactFor } from '@/features/contacts/service'
import { authenticateSiteKey, createSiteKeyFor, revokeSiteKeyFor } from '@/features/sites/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let a: ServiceCtx
let b: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const ua = await createTestUser()
  const ub = await createTestUser()
  a = { userId: ua.userId, accountId: (await createTestAccount(ua.userId)).accountId, role: grantFor('titolare') }
  b = { userId: ub.userId, accountId: (await createTestAccount(ub.userId)).accountId, role: grantFor('titolare') }
})

async function newKey(ctx = a) {
  const r = await createSiteKeyFor(ctx, 'Sito pizzeria')
  if (!r.ok) throw new Error(r.error)
  return r.data
}

describe('site keys', () => {
  test('a created key authenticates to its account', async () => {
    const { key } = await newKey()
    expect(await authenticateSiteKey(`Bearer ${key}`)).toMatchObject({ accountId: a.accountId })
  })

  test('a revoked key is refused', async () => {
    const { id, key } = await newKey()
    await revokeSiteKeyFor(a, id)
    expect(await authenticateSiteKey(`Bearer ${key}`)).toBeNull()
  })

  test('a wrong or malformed header is refused', async () => {
    await newKey()
    for (const h of [null, '', 'Bearer ', 'Basic abc', 'Bearer crm_site_nonesiste']) expect(await authenticateSiteKey(h)).toBeNull()
  })

  test('the stored row never contains the key in clear', async () => {
    const { key } = await newKey()
    const rows = await adminDb.select().from(siteKeys)
    expect(JSON.stringify(rows)).not.toContain(key)
  })

  test('collaborator cannot create keys', async () => {
    expect(await createSiteKeyFor({ ...a, role: grantFor('collaboratore') }, 'x')).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('a key of another account cannot be revoked', async () => {
    const { id, key } = await newKey(b)
    await revokeSiteKeyFor(a, id)
    expect(await authenticateSiteKey(`Bearer ${key}`)).toMatchObject({ accountId: b.accountId })
  })
})

describe('site database role', () => {
  test('site role sees only its account', async () => {
    await createContactFor(a, { firstName: 'Di A' })
    await createContactFor(b, { firstName: 'Di B' })
    const rows = await withSiteDb(a.accountId, tx => tx.select({ firstName: contacts.firstName }).from(contacts))
    expect(rows.map(r => r.firstName)).toEqual(['Di A'])
  })

  test('site role cannot write into another account', async () => {
    await expect(withSiteDb(a.accountId, tx => tx.insert(contacts).values({ accountId: b.accountId, firstName: 'Intruso' }))).rejects.toThrow()
    expect(await adminDb.select().from(contacts).where(eq(contacts.firstName, 'Intruso'))).toEqual([])
  })

  test('site role cannot read memberships or audit_log', async () => {
    await expect(withSiteDb(a.accountId, tx => tx.select().from(memberships))).rejects.toThrow()
    await expect(withSiteDb(a.accountId, tx => tx.select().from(auditLog))).rejects.toThrow()
  })
})
