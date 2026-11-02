import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { auditLog, roles } from '@/db/schema'
import { grantFor } from '@/features/members/permissions'
import { createRoleFor, deleteRoleFor, listRoles, setMemberRoleFor, updateRoleFor } from '@/features/members/roles'
import { removeMemberFor } from '@/features/members/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx
let accountId: string

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId)).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
})

const presetId = async (preset: string) =>
  (
    await adminDb
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.accountId, accountId), eq(roles.preset, preset as never)))
  )[0].id

describe('roles management', () => {
  test('lists the ready-made roles with how many people have them', async () => {
    const list = await withUserDb(owner.userId, tx => listRoles(tx, accountId))
    expect(list.find(r => r.preset === 'titolare')).toMatchObject({ name: 'Titolare', members: 1 })
    expect(list).toHaveLength(6)
  })

  test('creates a role, keeping only allowed actions and adding view', async () => {
    const r = await createRoleFor(owner, { name: 'Magazzino', permissions: { orders: ['edit', 'delete'] } as never })
    if (!r.ok) throw new Error(r.error)
    const [row] = await adminDb.select().from(roles).where(eq(roles.id, r.data.id))
    expect(row.permissions).toEqual({ orders: ['view', 'edit'] })
  })

  test('can start from an existing role', async () => {
    const r = await createRoleFor(owner, { name: 'Cassa serale', permissions: {}, from: await presetId('cassa') })
    if (!r.ok) throw new Error(r.error)
    const [row] = await adminDb.select().from(roles).where(eq(roles.id, r.data.id))
    expect(row.permissions).toMatchObject({ orders: ['view', 'edit'], loyalty_desk: ['view', 'edit'] })
  })

  test('the name is unique in the account', async () => {
    expect(await createRoleFor(owner, { name: 'marketing', permissions: {} })).toMatchObject({ ok: false, code: 'conflict' })
  })

  test('Titolare cannot be changed nor deleted', async () => {
    const t = await presetId('titolare')
    expect(await updateRoleFor(owner, t, { name: 'Capo', permissions: {} })).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await deleteRoleFor(owner, t)).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('a role given to someone cannot be deleted', async () => {
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, 'cassa')
    expect(await deleteRoleFor(owner, await presetId('cassa'))).toMatchObject({ ok: false, code: 'conflict' })
    expect(await deleteRoleFor(owner, await presetId('marketing'))).toMatchObject({ ok: true })
  })

  test('the last owner keeps the role and cannot be removed', async () => {
    expect(await setMemberRoleFor(owner, owner.userId, await presetId('cassa'))).toMatchObject({ ok: false, code: 'conflict' })
    expect(await removeMemberFor(owner, owner.userId)).toMatchObject({ ok: false, code: 'conflict' })
  })

  test('a role of another account cannot be given', async () => {
    const o2 = await createTestUser()
    const b = (await createTestAccount(o2.userId)).accountId
    const [foreign] = await adminDb
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.accountId, b), eq(roles.preset, 'responsabile')))
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, 'cassa')
    expect(await setMemberRoleFor(owner, u.userId, foreign.id)).toMatchObject({ ok: false, code: 'not_found' })
  })

  test('only the owner manages roles', async () => {
    const r = await createTestUser()
    await memberWithRole(accountId, r.userId, 'responsabile')
    const resp: ServiceCtx = { userId: r.userId, accountId, role: grantFor('responsabile') }
    expect(await createRoleFor(resp, { name: 'X', permissions: {} })).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await setMemberRoleFor(resp, r.userId, await presetId('titolare'))).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('every change is written in the activity log', async () => {
    const c = await createRoleFor(owner, { name: 'Magazzino', permissions: { orders: ['view'] } })
    if (!c.ok) throw new Error(c.error)
    await updateRoleFor(owner, c.data.id, { name: 'Magazzino', permissions: { orders: ['view', 'edit'] } })
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, 'cassa')
    await setMemberRoleFor(owner, u.userId, c.data.id)
    await setMemberRoleFor(owner, u.userId, await presetId('cassa'))
    await deleteRoleFor(owner, c.data.id)
    const actions = (await adminDb.select({ action: auditLog.action }).from(auditLog).where(eq(auditLog.accountId, accountId))).map(a => a.action)
    expect(actions).toEqual(expect.arrayContaining(['role_created', 'role_updated', 'member_role_changed', 'role_deleted']))
  })
})
