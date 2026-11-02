import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { memberships, roles } from '@/db/schema'
import { PRESETS } from '@/features/members/permissions'
import { resolveAccount } from '@/lib/context'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: string
let accountId: string

beforeEach(async () => {
  await resetDb()
  owner = (await createTestUser()).userId
  accountId = (await createTestAccount(owner)).accountId
})

const permitted = (userId: string, area: string, action: string) =>
  withUserDb(userId, async tx => (await tx.execute<{ id: string }>(sql`select public.permitted_account_ids(${area}, ${action}) as id`)).map(r => r.id))

describe('roles in the database', () => {
  test('a new account gets exactly the six ready-made roles', async () => {
    const rows = await adminDb.select({ preset: roles.preset, name: roles.name }).from(roles).where(eq(roles.accountId, accountId))
    expect(rows.map(r => r.preset).sort()).toEqual(['cassa', 'collaboratore', 'marketing', 'responsabile', 'sola_lettura', 'titolare'])
    expect(rows.find(r => r.preset === 'cassa')?.name).toBe('Cassa / banco')
  })

  test('the permissions of the ready-made roles in the database are those of the code', async () => {
    const rows = await adminDb.select({ preset: roles.preset, permissions: roles.permissions }).from(roles).where(eq(roles.accountId, accountId))
    for (const r of rows) expect(r.permissions, r.preset!).toEqual(PRESETS[r.preset!].permissions)
  })

  test('the creator is Titolare', async () => {
    expect(await resolveAccount(owner, null)).toMatchObject({ accountId, role: { preset: 'titolare', owner: true } })
  })

  test('permitted_account_ids follows the role', async () => {
    const mk = (await createTestUser()).userId
    const cash = (await createTestUser()).userId
    await memberWithRole(accountId, mk, 'marketing')
    await memberWithRole(accountId, cash, 'cassa')
    expect(await permitted(mk, 'orders', 'view')).toEqual([])
    expect(await permitted(cash, 'orders', 'view')).toEqual([accountId])
    expect(await permitted(owner, 'settings', 'edit')).toEqual([accountId])
    expect(await permitted(cash, 'settings', 'edit')).toEqual([])
  })

  test('a role change counts from the next request', async () => {
    const u = (await createTestUser()).userId
    await memberWithRole(accountId, u, 'cassa')
    expect(await resolveAccount(u, accountId)).toMatchObject({ role: { preset: 'cassa' } })
    const [mk] = await adminDb
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.accountId, accountId), eq(roles.preset, 'marketing')))
    await adminDb
      .update(memberships)
      .set({ roleId: mk.id })
      .where(and(eq(memberships.accountId, accountId), eq(memberships.userId, u)))
    expect(await resolveAccount(u, accountId)).toMatchObject({ role: { preset: 'marketing', permissions: { contacts: ['view', 'edit', 'export'] } } })
    expect(await permitted(u, 'orders', 'view')).toEqual([])
  })

  test('the same person can have different roles in two accounts', async () => {
    const other = (await createTestUser()).userId
    const b = (await createTestAccount(other, 'Attività B')).accountId
    await memberWithRole(b, owner, 'cassa')
    expect(await resolveAccount(owner, accountId)).toMatchObject({ accountId, role: { preset: 'titolare' } })
    expect(await resolveAccount(owner, b)).toMatchObject({ accountId: b, role: { preset: 'cassa', owner: false } })
    expect((await permitted(owner, 'settings', 'edit')).sort()).toEqual([accountId])
  })

  test('only the owner can write roles', async () => {
    const r = (await createTestUser()).userId
    await memberWithRole(accountId, r, 'responsabile')
    await expect(withUserDb(r, tx => tx.insert(roles).values({ accountId, name: 'Furbo', permissions: {} }))).rejects.toThrow()
    await withUserDb(owner, tx => tx.insert(roles).values({ accountId, name: 'Magazzino', permissions: { orders: ['view'] } }))
    expect(await adminDb.select().from(roles).where(eq(roles.name, 'Magazzino'))).toHaveLength(1)
  })
})
