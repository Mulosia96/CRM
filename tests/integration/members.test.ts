import { grantFor } from '@/features/members/permissions'
import { beforeEach, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { roles } from '@/db/schema'
import { setMemberRoleFor } from '@/features/members/roles'
import { addMember, removeMemberFor } from '@/features/members/service'
import { createTestAccount, createTestUser, resetDb, memberWithRole } from './helpers'

let owner: { userId: string }
let accountId: string

beforeEach(async () => {
  await resetDb()
  owner = await createTestUser()
  accountId = (await createTestAccount(owner.userId)).accountId
})

const ownerCtx = () => ({ userId: owner.userId, accountId, role: grantFor('titolare') })

test('removing the only owner is refused', async () => {
  expect(await removeMemberFor(ownerCtx(), owner.userId)).toMatchObject({ ok: false, code: 'conflict' })
})

test('demoting the only owner is refused', async () => {
  expect(await setMemberRoleFor(ownerCtx(), owner.userId, await presetRole(accountId, 'collaboratore'))).toMatchObject({ ok: false, code: 'conflict' })
})

test('collaborator cannot invite', async () => {
  const c = await createTestUser()
  await memberWithRole(accountId, c.userId, 'collaboratore')
  const r = await addMember({ userId: c.userId, accountId, role: grantFor('collaboratore') }, 'nuovo@test.local', await presetRole(accountId, 'collaboratore'))
  expect(r).toMatchObject({ ok: false, code: 'forbidden' })
})

test('owner adds an existing user as collaborator', async () => {
  const other = await createTestUser()
  const r = await addMember(ownerCtx(), other.email, await presetRole(accountId, 'collaboratore'))
  expect(r).toEqual({ ok: true, data: null })
})

test('owner can remove a collaborator', async () => {
  const c = await createTestUser()
  await memberWithRole(accountId, c.userId, 'collaboratore')
  expect(await removeMemberFor(ownerCtx(), c.userId)).toEqual({ ok: true, data: null })
})

async function presetRole(accountId: string, preset: string): Promise<string> {
  const [r] = await adminDb
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.accountId, accountId), eq(roles.preset, preset as never)))
  return r.id
}
