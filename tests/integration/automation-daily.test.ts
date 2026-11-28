import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { automationEnrollments, automations, consents, contacts, emailMessages, orders, segments } from '@/db/schema'
import { maybeRunDaily, monthDaysOn, runDaily } from '@/features/automations/daily'
import { syncAutomationSegments } from '@/features/automations/segments'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let accountId: string
const DAY = 86_400_000

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
})

async function person(name: string, extra: Partial<typeof contacts.$inferInsert> = {}) {
  const [c] = await adminDb
    .insert(contacts)
    .values({ accountId, firstName: name, email: `${name.toLowerCase()}@example.com`, ...extra })
    .returning({ id: contacts.id })
  await adminDb.insert(consents).values({ accountId, contactId: c.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
  return c.id
}

async function automation(trigger: Record<string, unknown>, extra: Partial<typeof automations.$inferInsert> = {}) {
  const [a] = await adminDb
    .insert(automations)
    .values({ accountId, name: 'Prova', kind: 'trigger', status: 'active', trigger, steps: [{ id: 'end', type: 'end' }], activatedAt: new Date(), ...extra })
    .returning()
  return a
}
const entries = (automationId: string) => adminDb.select().from(automationEnrollments).where(eq(automationEnrollments.automationId, automationId))
/** 10:00 in Rome of a calendar day (winter time). */
const romeMorning = (day: string) => new Date(`${day}T09:00:00Z`)

describe('birthday', () => {
  test('enters on the day, not the day before or after; twice the same day enters once', async () => {
    const auto = await automation({ type: 'birthday', daysBefore: 0 }, { reentry: 'yearly' })
    await person('Anna', { birthDate: '1990-03-03' })
    await runDaily(romeMorning('2027-03-02'))
    expect(await entries(auto.id)).toHaveLength(0)
    await runDaily(romeMorning('2027-03-03'))
    await runDaily(romeMorning('2027-03-03'))
    const list = await entries(auto.id)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ entryKey: '2027', context: { date: '2027-03-03' } })
    await runDaily(romeMorning('2027-03-04'))
    expect(await entries(auto.id)).toHaveLength(1)
  })

  test('29 February counts on 28 February when the year is not a leap year', async () => {
    expect(monthDaysOn('2027-02-28')).toEqual([
      [2, 28],
      [2, 29],
    ])
    expect(monthDaysOn('2028-02-28')).toEqual([[2, 28]])
    const auto = await automation({ type: 'birthday', daysBefore: 0 }, { reentry: 'yearly' })
    await person('Bea', { birthDate: '2000-02-29' })
    await runDaily(romeMorning('2027-02-28'))
    expect(await entries(auto.id)).toHaveLength(1)
  })

  test('without a birth date, the day and month of the loyalty card count; three days before', async () => {
    const auto = await automation({ type: 'birthday', daysBefore: 3 }, { reentry: 'yearly' })
    const carla = await person('Carla')
    const { loyaltyCards } = await import('@/db/schema')
    await adminDb.insert(loyaltyCards).values({ accountId, contactId: carla, enrolledVia: 'cassa', birthdayDay: 10, birthdayMonth: 6 })
    await runDaily(romeMorning('2027-06-07'))
    expect((await entries(auto.id))[0]).toMatchObject({ contactId: carla, context: { date: '2027-06-10' } })
  })
})

describe('absence', () => {
  const order = (contactId: string, day: string) =>
    adminDb
      .insert(orders)
      .values({ accountId, contactId, channel: 'banco', status: 'completed', totalCents: 1000, paidCents: 1000, orderedAt: romeMorning(day) })

  test('"has not bought for 60 days": enters on day 60, not 59; after a new order and 60 more days only with "every time"', async () => {
    const never = await automation({ type: 'no_order_for', days: 60 })
    const every = await automation({ type: 'no_order_for', days: 60 }, { reentry: 'every', reentryDays: 30 })
    const anna = await person('Anna')
    await order(anna, '2027-01-01')
    await runDaily(romeMorning('2027-03-01')) // 59 days
    expect(await entries(never.id)).toHaveLength(0)
    await runDaily(romeMorning('2027-03-02')) // 60 days
    expect(await entries(never.id)).toHaveLength(1)
    expect(await entries(every.id)).toHaveLength(1)
    // The engine closes the entries ("end"), she buys again and disappears again.
    await adminDb.update(automationEnrollments).set({ status: 'done' })
    await order(anna, '2027-04-01')
    await runDaily(romeMorning('2027-05-31'))
    expect(await entries(never.id)).toHaveLength(1)
    expect(await entries(every.id)).toHaveLength(2)
  })

  test('"does not open the last 5 emails": only with 5 emails in a row without opens or clicks', async () => {
    const auto = await automation({ type: 'inactive_email', emails: 5 })
    const anna = await person('Anna')
    const bruno = await person('Bruno')
    const send = async (contactId: string, n: number, opened = false) => {
      for (let i = 0; i < n; i++)
        await adminDb.insert(emailMessages).values({
          accountId,
          contactId,
          kind: 'campaign',
          toEmail: 'x@example.com',
          subject: 'x',
          status: 'sent',
          sentAt: new Date(Date.parse('2027-01-01T09:00:00Z') + i * DAY + (opened ? 0 : 3600_000)),
          openedAt: opened ? new Date() : null,
        })
    }
    await send(anna, 5)
    await send(bruno, 1, true) // opened the oldest one
    await send(bruno, 4)
    await runDaily(romeMorning('2027-02-01'))
    expect((await entries(auto.id)).map(e => e.contactId)).toEqual([anna])
  })
})

describe('segment', () => {
  test('at the switch on nobody of the segment enters; an hour later only the new one', async () => {
    const [seg] = await adminDb
      .insert(segments)
      .values({
        accountId,
        name: 'Cagliari',
        objectType: 'contact',
        kind: 'dynamic',
        definition: { match: 'all', conditions: [{ field: 'email', op: 'contains', value: '@cagliari.it' }] },
      })
      .returning()
    for (let i = 0; i < 10; i++) await person(`P${i}`, { email: `p${i}@cagliari.it` })
    await person('Fuori')
    const auto = await automation({ type: 'segment_entered', segmentId: seg.id })
    await syncAutomationSegments(new Date())
    expect(await entries(auto.id)).toHaveLength(0)
    const nuova = await person('Nuova', { email: 'nuova@cagliari.it' })
    await syncAutomationSegments(new Date())
    expect((await entries(auto.id)).map(e => e.contactId)).toEqual([nuova])
    expect((await entries(auto.id))[0].via).toBe('segment')
  })
})

describe('the daily check', () => {
  test('not at 5:59, yes at 6:00 Rome time, once; with summer time still at 6 in Rome', async () => {
    expect(await maybeRunDaily(new Date('2026-12-01T04:59:00Z'))).toBe(false)
    expect(await maybeRunDaily(new Date('2026-12-01T05:00:00Z'))).toBe(true)
    expect(await maybeRunDaily(new Date('2026-12-01T12:00:00Z'))).toBe(false)
    // 29 March 2026 is the change to summer time: 6:00 in Rome is 4:00 UTC.
    expect(await maybeRunDaily(new Date('2026-03-29T03:59:00Z'))).toBe(false)
    await adminDb.execute(`update automation_runs_state set value = '2026-03-28' where key = 'daily'` as never)
    expect(await maybeRunDaily(new Date('2026-03-29T04:00:00Z'))).toBe(true)
  })
})
