import { beforeEach, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { memberships } from '@/db/schema'
import { addMember, changeMemberRoleFor, removeMemberFor } from '@/features/members/service'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let owner: { userId: string }
let accountId: string

beforeEach(async () => {
  await resetDb()
  owner = await createTestUser()
  accountId = (await createTestAccount(owner.userId)).accountId
})

const ownerCtx = () => ({ userId: owner.userId, accountId, role: 'owner' as const })

test('removing the only owner is refused', async () => {
  expect(await removeMemberFor(ownerCtx(), owner.userId)).toMatchObject({ ok: false, code: 'conflict' })
})

test('demoting the only owner is refused', async () => {
  expect(await changeMemberRoleFor(ownerCtx(), owner.userId, 'collaborator')).toMatchObject({ ok: false, code: 'conflict' })
})

test('collaborator cannot invite', async () => {
  const c = await createTestUser()
  await adminDb.insert(memberships).values({ accountId, userId: c.userId, role: 'collaborator' })
  const r = await addMember({ userId: c.userId, accountId, role: 'collaborator' }, 'nuovo@test.local', 'collaborator')
  expect(r).toMatchObject({ ok: false, code: 'forbidden' })
})

test('owner adds an existing user as collaborator', async () => {
  const other = await createTestUser()
  const r = await addMember(ownerCtx(), other.email, 'collaborator')
  expect(r).toEqual({ ok: true, data: null })
})

test('owner can remove a collaborator', async () => {
  const c = await createTestUser()
  await adminDb.insert(memberships).values({ accountId, userId: c.userId, role: 'collaborator' })
  expect(await removeMemberFor(ownerCtx(), c.userId)).toEqual({ ok: true, data: null })
})
