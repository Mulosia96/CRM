import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { automationEnrollments, automationManualJobs, automations, consents, contacts, eventPeople, events, notifications, subscriptions } from '@/db/schema'
import { runDaily } from '@/features/automations/daily'
import { enrollByHandFor, processManualJobs } from '@/features/automations/manual'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Partenze nuove (plan tappa 11, Task 4): some days before or after an event of the CRM, and by hand.

let accountId: string
let owner: ServiceCtx
let marketing: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  const m = await createTestUser()
  await memberWithRole(accountId, m.userId, 'marketing')
  marketing = { userId: m.userId, accountId, role: grantFor('marketing') }
})

async function person(name: string, consent = true) {
  const [c] = await adminDb
    .insert(contacts)
    .values({ accountId, firstName: name, email: `${name.toLowerCase()}@example.com` })
    .returning({ id: contacts.id })
  if (consent) await adminDb.insert(consents).values({ accountId, contactId: c.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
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

describe('the date of an event', () => {
  async function fair() {
    const [e] = await adminDb.insert(events).values({ accountId, name: 'Fiera', type: 'live', startsOn: '2027-03-10', endsOn: '2027-03-12' }).returning({ id: events.id })
    const anna = await person('Anna')
    const bruno = await person('Bruno')
    const carla = await person('Carla')
    await adminDb.insert(eventPeople).values([
      { accountId, eventId: e.id, contactId: anna, status: 'registered' },
      { accountId, eventId: e.id, contactId: bruno, status: 'invited' },
      { accountId, eventId: e.id, contactId: carla, status: 'present' },
    ])
    return { event: e.id, anna, bruno, carla }
  }

  test('2 days before the start, only for the people with the chosen status, once per event', async () => {
    const { event, anna } = await fair()
    const auto = await automation({ type: 'event_date', eventId: null, statuses: ['registered'], when: 'before', days: 2 }, { reentry: 'yearly' })
    await runDaily(romeMorning('2027-03-07'))
    expect(await entries(auto.id)).toHaveLength(0)
    await runDaily(romeMorning('2027-03-08'))
    await runDaily(romeMorning('2027-03-08'))
    const list = await entries(auto.id)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ contactId: anna, entryKey: `event:${event}`, context: { eventId: event, eventName: 'Fiera', date: '2027-03-10' } })
  })

  test('1 day after the end, for the people of that event', async () => {
    const { event, bruno, carla } = await fair()
    const other = await automation({ type: 'event_date', eventId: crypto.randomUUID(), statuses: ['present'], when: 'after', days: 1 })
    const auto = await automation({ type: 'event_date', eventId: event, statuses: ['invited', 'present'], when: 'after', days: 1 })
    await runDaily(romeMorning('2027-03-12'))
    expect(await entries(auto.id)).toHaveLength(0)
    await runDaily(romeMorning('2027-03-13'))
    expect((await entries(auto.id)).map(e => e.contactId).sort()).toEqual([bruno, carla].sort())
    expect(await entries(other.id)).toHaveLength(0)
  })
})

describe('by hand', () => {
  test('the chosen people enter now; who has no consent or is already inside does not', async () => {
    const auto = await automation({ type: 'manual' }, { steps: [{ id: 'e', type: 'end' }] })
    const anna = await person('Anna')
    const bruno = await person('Bruno', false)
    // With an email step, consent counts.
    await adminDb
      .update(automations)
      .set({ steps: [{ id: 'm', type: 'wait', days: 1 }] })
      .where(eq(automations.id, auto.id))
    expect(await enrollByHandFor(owner, auto.id, { contactIds: [anna, bruno] })).toMatchObject({ ok: true, data: { mode: 'now', entered: 2, skipped: 0 } })
    expect(await enrollByHandFor(owner, auto.id, { contactIds: [anna] })).toMatchObject({ ok: true, data: { mode: 'now', entered: 0, skipped: 1 } })
    expect(await entries(auto.id)).toHaveLength(2)
  })

  test('everyone of a search of the contacts list', async () => {
    const auto = await automation({ type: 'manual' })
    await person('Anna')
    await person('Annalisa')
    await person('Bruno')
    expect(await enrollByHandFor(owner, auto.id, { list: { q: 'anna' } })).toMatchObject({ ok: true, data: { mode: 'now', entered: 2 } })
  })

  test('only who can switch automations on; only an automation on that starts by hand', async () => {
    const anna = await person('Anna')
    const auto = await automation({ type: 'manual' })
    expect(await enrollByHandFor(marketing, auto.id, { contactIds: [anna] })).toMatchObject({ ok: true })
    const [u] = [await createTestUser()]
    await memberWithRole(accountId, u.userId, 'cassa')
    expect(await enrollByHandFor({ userId: u.userId, accountId, role: grantFor('cassa') }, auto.id, { contactIds: [anna] })).toMatchObject({ ok: false, code: 'forbidden' })
    const birthday = await automation({ type: 'birthday', daysBefore: 0 })
    expect(await enrollByHandFor(owner, birthday.id, { contactIds: [anna] })).toMatchObject({ ok: false, code: 'invalid' })
    const off = await automation({ type: 'manual' }, { status: 'draft' })
    expect(await enrollByHandFor(owner, off.id, { contactIds: [anna] })).toMatchObject({ ok: false, code: 'conflict' })
  })

  test('more than 1,000 people enter in blocks, and who asked gets a notice', async () => {
    const auto = await automation({ type: 'manual' }, { name: 'Richiamo' })
    const rows = await adminDb
      .insert(contacts)
      .values(Array.from({ length: 1_200 }, (_, i) => ({ accountId, firstName: `P${i}`, email: `p${i}@example.com` })))
      .returning({ id: contacts.id })
    const r = await enrollByHandFor(owner, auto.id, { contactIds: rows.map(x => x.id) })
    expect(r).toMatchObject({ ok: true, data: { mode: 'background', people: 1_200 } })
    expect(await entries(auto.id)).toHaveLength(0)
    expect(await processManualJobs()).toBe(500)
    expect(await processManualJobs()).toBe(500)
    expect(await adminDb.select().from(notifications).where(eq(notifications.userId, owner.userId))).toHaveLength(0)
    expect(await processManualJobs()).toBe(200)
    const [job] = await adminDb.select().from(automationManualJobs)
    expect(job).toMatchObject({ done: 1_200, entered: 1_200 })
    expect(job.finishedAt).not.toBeNull()
    const [n] = await adminDb.select().from(notifications).where(eq(notifications.userId, owner.userId))
    expect(n).toMatchObject({ title: '“Richiamo”: sono entrate 1200 persone', href: `/automazioni/${auto.id}/risultati` })
    expect(await processManualJobs()).toBe(0)
  })

  test('another business cannot use an automation or people that are not its own; nothing enters in read-only', async () => {
    const anna = await person('Anna')
    const auto = await automation({ type: 'manual' })
    const o2 = await createTestUser()
    const other = (await createTestAccount(o2.userId, 'Altro')).accountId
    const stranger: ServiceCtx = { userId: o2.userId, accountId: other, role: grantFor('titolare') }
    expect(await enrollByHandFor(stranger, auto.id, { contactIds: [anna] })).toMatchObject({ ok: false, code: 'not_found' })
    const [mine] = await adminDb
      .insert(automations)
      .values({ accountId: other, name: 'Mia', kind: 'trigger', status: 'active', trigger: { type: 'manual' }, steps: [{ id: 'end', type: 'end' }], activatedAt: new Date() })
      .returning()
    // Anna is not a person of the other business: nobody to put in.
    expect(await enrollByHandFor(stranger, mine.id, { contactIds: [anna] })).toMatchObject({ ok: false, code: 'invalid' })
    await adminDb.update(subscriptions).set({ status: 'read_only' }).where(eq(subscriptions.accountId, accountId))
    expect(await enrollByHandFor(owner, auto.id, { contactIds: [anna] })).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await entries(auto.id)).toHaveLength(0)
  })
})
