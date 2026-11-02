import { beforeEach, describe, expect, test } from 'vitest'
import { checkSwitchAccount, resolveAccount } from '@/lib/context'
import { createTestAccount, createTestUser, resetDb, memberWithRole } from './helpers'

describe('current account resolution', () => {
  let user: { userId: string }
  let accountA: string
  let accountB: string
  let foreign: string

  beforeEach(async () => {
    await resetDb()
    user = await createTestUser()
    accountA = (await createTestAccount(user.userId, 'A')).accountId
    const owner = await createTestUser()
    accountB = (await createTestAccount(owner.userId, 'B')).accountId
    await memberWithRole(accountB, user.userId, 'collaboratore')
    const stranger = await createTestUser()
    foreign = (await createTestAccount(stranger.userId, 'C')).accountId
  })

  test('resolveAccount returns requested account when member', async () => {
    expect(await resolveAccount(user.userId, accountB)).toMatchObject({ accountId: accountB, role: { preset: 'collaboratore' } })
  })

  test('resolveAccount ignores a cookie pointing to a foreign account', async () => {
    expect(await resolveAccount(user.userId, foreign)).toMatchObject({ accountId: accountA, role: { preset: 'titolare' } })
  })

  test('resolveAccount ignores a malformed cookie', async () => {
    expect(await resolveAccount(user.userId, 'non-un-uuid')).toMatchObject({ accountId: accountA, role: { preset: 'titolare' } })
  })

  test('resolveAccount returns null for user without accounts', async () => {
    const lonely = await createTestUser()
    expect(await resolveAccount(lonely.userId, null)).toBeNull()
  })

  test('switchAccount refuses a foreign account', async () => {
    expect(await checkSwitchAccount(user.userId, foreign)).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('switchAccount accepts an account of the user', async () => {
    expect(await checkSwitchAccount(user.userId, accountB)).toEqual({ ok: true, data: null })
  })
})
