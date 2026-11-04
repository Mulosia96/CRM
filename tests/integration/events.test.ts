import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { campaigns, consents, contacts, emailMessages, eventPeople, orders, timelineEvents } from '@/db/schema'
import { createCampaignFor, updateCampaignFor } from '@/features/campaigns/service'
import { addOccasionFor, deleteOccasionFor, listOccasions } from '@/features/events/own-occasions'
import { eventReport } from '@/features/events/report'
import { createEventFor, deleteEventFor, quickAddPersonFor, setEventPersonFor, updateEventFor } from '@/features/events/service'
import { grantFor, type PresetKey } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx
let accountId: string
const as: Partial<Record<PresetKey, ServiceCtx>> = {}
const fair = { name: 'Fiera di Cagliari', type: 'live' as const, startsOn: '2026-11-20', endsOn: '2026-11-22', place: 'Cagliari' }

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId)).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  for (const preset of ['marketing', 'cassa'] as const) {
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, preset)
    as[preset] = { userId: u.userId, accountId, role: grantFor(preset) }
  }
})

async function newEvent() {
  const r = await createEventFor(owner, fair)
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

describe('an event', () => {
  test('ends on or after it starts', async () => {
    expect(await createEventFor(owner, { ...fair, endsOn: '2026-11-19' })).toMatchObject({ ok: false, code: 'invalid' })
    const id = await newEvent()
    expect(await updateEventFor(owner, id, { ...fair, startsOn: '2026-11-23' })).toMatchObject({ ok: false, code: 'invalid' })
  })

  test('the till role cannot create one', async () => {
    expect(await createEventFor(as.cassa!, fair)).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('a campaign can be linked only to an event of the same business', async () => {
    const o2 = await createTestUser()
    const other = (await createTestAccount(o2.userId)).accountId
    const foreign = await createEventFor({ userId: o2.userId, accountId: other, role: grantFor('titolare') }, fair)
    if (!foreign.ok) throw new Error(foreign.error)
    expect(await createCampaignFor(owner, { from: { blank: true }, eventId: foreign.data.id })).toMatchObject({ ok: false, code: 'not_found' })
    const mine = await createCampaignFor(owner, { from: { blank: true }, eventId: await newEvent() })
    expect(mine).toMatchObject({ ok: true })
    if (!mine.ok) return
    expect(await updateCampaignFor(owner, mine.data.id, { eventId: foreign.data.id })).toMatchObject({ ok: false, code: 'not_found' })
  })

  test('deleting it keeps its campaigns, no longer linked', async () => {
    const id = await newEvent()
    const [c] = await adminDb.insert(campaigns).values({ accountId, name: 'Invito', subject: 'x', blocks: [], eventId: id }).returning({ id: campaigns.id })
    expect(await deleteEventFor(owner, id)).toMatchObject({ ok: true })
    const [left] = await adminDb.select().from(campaigns).where(eq(campaigns.id, c.id))
    expect(left.eventId).toBeNull()
  })
})

describe('the people of an event', () => {
  test('adding a person by phone finds the one already there instead of a duplicate, and records the consent if ticked', async () => {
    const id = await newEvent()
    const [anna] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna', phone: '+393331234567' }).returning({ id: contacts.id })
    const r = await quickAddPersonFor(owner, id, { name: 'Anna Rossi', phone: '333 123 4567', consentEmail: false })
    expect(r).toEqual({ ok: true, data: { contactId: anna.id, created: false } })
    expect(await adminDb.select().from(contacts)).toHaveLength(1)
    expect(await adminDb.select().from(eventPeople)).toMatchObject([{ contactId: anna.id, status: 'registered' }])

    const n = await quickAddPersonFor(owner, id, { name: 'Bruno Verdi', email: 'bruno@example.com', consentEmail: true })
    if (!n.ok) throw new Error(n.error)
    expect(n.data.created).toBe(true)
    const [bruno] = await adminDb.select().from(contacts).where(eq(contacts.id, n.data.contactId))
    expect(bruno).toMatchObject({ firstName: 'Bruno', lastName: 'Verdi', email: 'bruno@example.com' })
    expect(await adminDb.select().from(consents).where(eq(consents.contactId, bruno.id))).toMatchObject([
      { purpose: 'email_marketing', status: 'granted', source: 'Evento: Fiera di Cagliari' },
    ])
  })

  test('a person needs a name and a phone or an email, and the permission to edit contacts too', async () => {
    const id = await newEvent()
    expect(await quickAddPersonFor(owner, id, { name: 'Carla' })).toMatchObject({ ok: false, code: 'invalid' })
    expect(await quickAddPersonFor(as.cassa!, id, { name: 'Carla', phone: '3331112222' })).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('the status changes and goes in the timeline', async () => {
    const id = await newEvent()
    const r = await quickAddPersonFor(owner, id, { name: 'Anna', phone: '3331234567' })
    if (!r.ok) throw new Error(r.error)
    expect(await setEventPersonFor(owner, id, r.data.contactId, 'present')).toMatchObject({ ok: true })
    expect(await adminDb.select().from(eventPeople)).toMatchObject([{ status: 'present' }])
    const events = await adminDb
      .select()
      .from(timelineEvents)
      .where(and(eq(timelineEvents.entityId, r.data.contactId), eq(timelineEvents.kind, 'event_status')))
    expect(events.map(e => e.data)).toContainEqual(expect.objectContaining({ eventName: 'Fiera di Cagliari', status: 'present' }))
  })
})

describe('the numbers of an event', () => {
  test('people reached across its campaigns are counted once; the orders only for roles that see them', async () => {
    const id = await newEvent()
    const people = []
    for (const name of ['Anna', 'Bruno', 'Carla']) {
      const [p] = await adminDb.insert(contacts).values({ accountId, firstName: name, email: `${name.toLowerCase()}@example.com` }).returning({ id: contacts.id })
      people.push(p.id)
    }
    const click = new Date(Date.now() - 2 * 86_400_000)
    for (const name of ['Invito', 'Promemoria']) {
      const [c] = await adminDb.insert(campaigns).values({ accountId, name, subject: 'x', blocks: [], status: 'sent', eventId: id }).returning({ id: campaigns.id })
      await adminDb.insert(emailMessages).values(
        people.map((contactId, i) => ({
          accountId,
          campaignId: c.id,
          contactId,
          toEmail: `p${i}@example.com`,
          kind: 'campaign' as const,
          subject: 'x',
          status: 'delivered' as const,
          sentAt: click,
          ...(i === 0 && name === 'Promemoria' ? { clicks: 1, firstClickAt: click, lastClickAt: click } : {}),
        })),
      )
    }
    await adminDb
      .insert(orders)
      .values({ accountId, contactId: people[0], channel: 'banco', status: 'completed', totalCents: 1800, paidCents: 1800, orderedAt: new Date(click.getTime() + 3_600_000) })
    await setEventPersonFor(owner, id, people[0], 'present')
    await setEventPersonFor(owner, id, people[1], 'registered')
    await setEventPersonFor(owner, id, people[2], 'invited')

    const r = await withUserDb(owner.userId, tx => eventReport(tx, accountId, id, owner.role))
    expect(r).toEqual({ reached: 3, invited: 3, registered: 2, present: 1, clicked: 1, campaigns: 2, sales: { orders: 1, totalCents: 1800 } })
    const m = await withUserDb(as.marketing!.userId, tx => eventReport(tx, accountId, id, as.marketing!.role))
    expect(m.sales).toBeUndefined()
  })
})

describe('the recurring dates of the business', () => {
  test('added with a real day of the month, listed, removed; not by the till role', async () => {
    expect(await addOccasionFor(owner, { name: 'Anniversario', month: 11, day: 15 })).toMatchObject({ ok: true })
    expect(await addOccasionFor(owner, { name: 'Sbagliata', month: 4, day: 31 })).toMatchObject({ ok: false, code: 'invalid' })
    expect(await addOccasionFor(owner, { name: ' ', month: 1, day: 1 })).toMatchObject({ ok: false, code: 'invalid' })
    expect(await addOccasionFor(as.cassa!, { name: 'Festa', month: 1, day: 1 })).toMatchObject({ ok: false, code: 'forbidden' })
    const list = await withUserDb(owner.userId, tx => listOccasions(tx, accountId))
    expect(list).toMatchObject([{ name: 'Anniversario', month: 11, day: 15 }])
    expect(await deleteOccasionFor(owner, list[0].id)).toMatchObject({ ok: true })
    expect(await withUserDb(owner.userId, tx => listOccasions(tx, accountId))).toEqual([])
  })
})
