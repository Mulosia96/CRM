import { beforeEach, describe, expect, test } from 'vitest'
import { withUserDb } from '@/db/client'
import { userPreferences } from '@/db/schema'
import { getPreferences, savePreferencesFor } from '@/features/preferences/service'
import { createTestUser, resetDb } from './helpers'

let a: { userId: string }
let b: { userId: string }

beforeEach(async () => {
  await resetDb()
  a = { userId: (await createTestUser()).userId }
  b = { userId: (await createTestUser()).userId }
})

const prefsOf = (userId: string) => withUserDb(userId, tx => getPreferences(tx, userId))

describe('user preferences', () => {
  test('a new user gets the dark theme and the full menu', async () => {
    expect(await prefsOf(a.userId)).toEqual({ theme: 'dark', navCollapsed: false, morningEmail: true, socialEmail: true })
  })

  test('the saved theme is read back, and saving twice updates the same row', async () => {
    expect(await savePreferencesFor(a, { theme: 'light' })).toEqual({ ok: true, data: null })
    expect(await savePreferencesFor(a, { navCollapsed: true })).toMatchObject({ ok: true })
    expect(await prefsOf(a.userId)).toEqual({ theme: 'light', navCollapsed: true, morningEmail: true, socialEmail: true })
  })

  test('a user cannot read or change the preferences of another user', async () => {
    await savePreferencesFor(a, { theme: 'light' })
    expect(await withUserDb(b.userId, tx => tx.select().from(userPreferences))).toEqual([])
    await withUserDb(b.userId, tx => tx.update(userPreferences).set({ theme: 'system' }))
    expect(await prefsOf(a.userId)).toMatchObject({ theme: 'light' })
  })

  test('a value outside the list is refused', async () => {
    expect(await savePreferencesFor(a, { theme: 'blu' as never })).toMatchObject({ ok: false, code: 'invalid' })
  })
})
