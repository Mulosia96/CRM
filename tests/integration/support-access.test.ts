import { grantFor, supportGrant } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { auditLog, contacts, platformAdmins, supportGrants } from '@/db/schema'
import { emptyFromTrashFor } from '@/features/bulk-ops/service'
import { createContactFor } from '@/features/contacts/service'
import { buildAccountExportFor } from '@/features/export/service'
import { grantSupportFor, revokeSupportFor } from '@/features/support/access'
import { checkSwitchAccount, resolveAccount } from '@/lib/context'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let owner: ServiceCtx
let adminId: string

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  owner = { userId: o.userId, accountId: (await createTestAccount(o.userId)).accountId, role: grantFor('titolare') }
  adminId = (await createTestUser()).userId
  await adminDb.insert(platformAdmins).values({ userId: adminId })
  await createContactFor(owner, { firstName: 'Anna', email: 'anna@example.com' })
})

const seen = () => withUserDb(adminId, tx => tx.select({ id: contacts.id }).from(contacts).where(eq(contacts.accountId, owner.accountId)))
const support = (): ServiceCtx => ({ userId: adminId, accountId: owner.accountId, role: supportGrant(new Date(Date.now() + 3_600_000), false) })

describe('support access', () => {
  test('without an access the platform admin reads nothing and cannot enter', async () => {
    expect(await seen()).toEqual([])
    expect(await resolveAccount(adminId, owner.accountId)).toBeNull()
    expect((await checkSwitchAccount(adminId, owner.accountId)).ok).toBe(false)
  })

  test('with the access: sees and changes, does not export or delete, and every write is in the register', async () => {
    expect((await grantSupportFor(owner)).ok).toBe(true)
    expect(await seen()).toHaveLength(1)
    const r = await resolveAccount(adminId, owner.accountId)
    expect(r?.role).toMatchObject({ name: 'Assistenza', owner: false, support: expect.anything() })
    expect((await checkSwitchAccount(adminId, owner.accountId)).ok).toBe(true)

    expect((await createContactFor(support(), { firstName: 'Bruno' })).ok).toBe(true)
    const audit = await adminDb
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.accountId, owner.accountId), eq(auditLog.actorUserId, adminId)))
    expect(audit.map(a => a.details)).toContainEqual(expect.objectContaining({ table: 'contacts', op: 'insert' }))

    expect(await buildAccountExportFor(support())).toMatchObject({ ok: false, code: 'forbidden' })
    const [anna] = await seen()
    expect(await emptyFromTrashFor(support(), 'contact', [anna.id])).toMatchObject({ ok: false, code: 'forbidden' })
    // The database says the same, whatever the app does.
    const can = await withUserDb(adminId, tx =>
      tx.execute(sql`select ${owner.accountId}::uuid in (select public.permitted_account_ids('contacts', 'delete')) as ok`),
    )
    expect((can as unknown as { ok: boolean }[])[0].ok).toBe(false)
  })

  test('it ends by itself, and the owner can take it back before', async () => {
    await grantSupportFor(owner)
    await adminDb.update(supportGrants).set({ expiresAt: new Date(Date.now() - 1000) })
    expect(await seen()).toEqual([])
    await grantSupportFor(owner)
    expect(await seen()).toHaveLength(1)
    expect((await revokeSupportFor(owner)).ok).toBe(true)
    expect(await seen()).toEqual([])
    const actions = (await adminDb.select().from(auditLog).where(eq(auditLog.accountId, owner.accountId))).map(a => a.action)
    expect(actions).toEqual(expect.arrayContaining(['support_access_granted', 'support_access_revoked']))
  })

  test('only the owner gives the access', async () => {
    expect(await grantSupportFor({ ...owner, role: grantFor('responsabile') })).toMatchObject({ ok: false, code: 'forbidden' })
  })
})
