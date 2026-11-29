import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { contacts, subscriptions, tags } from '@/db/schema'
import { getSubscription } from '@/features/billing/subscription'
import { createContactFor } from '@/features/contacts/service'
import { grantFor } from '@/features/members/permissions'
import { resolveAccount } from '@/lib/context'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let accountId: string
let ownerId: string
let staffId: string

beforeEach(async () => {
  await resetDb()
  ownerId = (await createTestUser()).userId
  accountId = (await createTestAccount(ownerId)).accountId
  staffId = (await createTestUser()).userId
  await memberWithRole(accountId, staffId, 'collaboratore')
})

const setSub = (values: Partial<typeof subscriptions.$inferInsert>) => adminDb.update(subscriptions).set(values).where(eq(subscriptions.accountId, accountId))
/** Drizzle wraps the database error: the reason is in `cause`. */
async function deniedByRls(p: Promise<unknown>) {
  const e = await p.then(
    () => null,
    (err: unknown) => err as { cause?: { message?: string } },
  )
  expect(e?.cause?.message ?? '').toMatch(/row-level security/)
}
const addContact = (userId: string, firstName: string) =>
  withUserDb(userId, tx => tx.insert(contacts).values({ accountId, firstName }).returning({ id: contacts.id }))

describe('subscriptions and read-only accounts', () => {
  test('a new account starts the 14-day trial of Pro, ending at midnight in Rome', async () => {
    const s = await withUserDb(ownerId, tx => getSubscription(tx, accountId))
    expect(s).toMatchObject({ planKey: 'pro', status: 'trialing', limits: { users: 10, contacts: 25000, automations: true } })
    const end = s!.trialEndsAt!
    const romeTime = end.toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' })
    expect(romeTime).toBe('00:00')
    const days = (end.getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(14)
    expect(days).toBeLessThanOrEqual(15.05)
  })

  test('only the owner reads the subscription', async () => {
    expect(await withUserDb(staffId, tx => getSubscription(tx, accountId))).toBeNull()
  })

  test('in read-only nobody writes, not even the owner, and everybody still reads', async () => {
    await addContact(ownerId, 'Prima')
    await setSub({ status: 'read_only' })
    await deniedByRls(addContact(ownerId, 'Dopo'))
    await deniedByRls(addContact(staffId, 'Dopo'))
    await deniedByRls(withUserDb(ownerId, tx => tx.insert(tags).values({ accountId, name: 'VIP' })))
    const changed = await withUserDb(ownerId, tx => tx.update(contacts).set({ firstName: 'X' }).where(eq(contacts.accountId, accountId)).returning())
    expect(changed).toHaveLength(0)
    expect(await withUserDb(staffId, tx => tx.select().from(contacts).where(eq(contacts.accountId, accountId)))).toHaveLength(1)
  })

  test('the role knows it is read-only, and the services say why', async () => {
    expect((await resolveAccount(ownerId, accountId))!.role.readOnly).toBe(false)
    await setSub({ status: 'trialing', trialEndsAt: new Date(Date.now() - 1000) })
    const { role } = (await resolveAccount(ownerId, accountId))!
    expect(role.readOnly).toBe(true)
    const r = await createContactFor({ userId: ownerId, accountId, role }, { firstName: 'Nuovo' })
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('sola lettura') })
  })

  test('free months and a payment being retried keep the account working; a suspension stops it', async () => {
    await setSub({ status: 'read_only', freeUntil: new Date(Date.now() + 86_400_000) })
    await expect(addContact(ownerId, 'Regalo')).resolves.toHaveLength(1)
    await setSub({ status: 'past_due', freeUntil: null })
    await expect(addContact(ownerId, 'Riprova')).resolves.toHaveLength(1)
    await setSub({ status: 'suspended', freeUntil: new Date('2099-12-31') })
    await deniedByRls(addContact(ownerId, 'Sospeso'))
  })

  test('accounts are separate: a read-only account does not block another one of the same person', async () => {
    const other = (await createTestAccount(ownerId)).accountId
    await setSub({ status: 'read_only' })
    await expect(withUserDb(ownerId, tx => tx.insert(contacts).values({ accountId: other, firstName: 'Altrove' }).returning())).resolves.toHaveLength(1)
    expect(grantFor('titolare').readOnly).toBeUndefined()
  })
})
