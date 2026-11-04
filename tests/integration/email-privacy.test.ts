import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { campaigns, contacts, emailMessages, eventPeople, events, listSubscriptions, mailingLists } from '@/db/schema'
import { undoBulkOperation } from '@/features/bulk-ops/service'
import { mergeContactsFor } from '@/features/contacts/merge'
import { erasePersonFor } from '@/features/gdpr/erase'
import { exportPersonFor } from '@/features/gdpr/person-export'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx
let accountId: string
let listId: string
let campaignId: string
let eventId: string

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId)).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  ;[{ id: listId }] = await adminDb.insert(mailingLists).values({ accountId, name: 'Newsletter' }).returning({ id: mailingLists.id })
  ;[{ id: campaignId }] = await adminDb
    .insert(campaigns)
    .values({ accountId, name: 'Promo', subject: 'Offerta', blocks: [], status: 'sent' })
    .returning({ id: campaigns.id })
  ;[{ id: eventId }] = await adminDb
    .insert(events)
    .values({ accountId, name: 'Fiera', type: 'live', startsOn: '2026-11-20', endsOn: '2026-11-20' })
    .returning({ id: events.id })
})

async function person(name: string, status: 'subscribed' | 'unsubscribed' | 'pending', eventStatus?: 'invited' | 'present') {
  const email = `${name.toLowerCase()}@example.com`
  const [p] = await adminDb.insert(contacts).values({ accountId, firstName: name, email }).returning({ id: contacts.id })
  await adminDb.insert(listSubscriptions).values({ accountId, listId, contactId: p.id, status, source: 'manual' })
  if (eventStatus) await adminDb.insert(eventPeople).values({ accountId, eventId, contactId: p.id, status: eventStatus })
  return p.id
}

const subscriptionOf = async (contactId: string) =>
  (await adminDb.select().from(listSubscriptions).where(eq(listSubscriptions.contactId, contactId))).map(s => s.status)

describe('merging two contacts', () => {
  test('an unsubscription wins, emails and events move to the kept person, and undo puts everything back', async () => {
    const a = await person('Anna', 'subscribed', 'invited')
    const b = await person('Anna2', 'unsubscribed', 'present')
    const [m] = await adminDb
      .insert(emailMessages)
      .values({ accountId, campaignId, contactId: b, toEmail: 'anna2@example.com', kind: 'campaign', subject: 'Offerta', status: 'delivered' })
      .returning({ id: emailMessages.id })

    const r = await mergeContactsFor(owner, a, b)
    if (!r.ok) throw new Error(r.error)
    expect(await subscriptionOf(a)).toEqual(['unsubscribed'])
    const [moved] = await adminDb.select().from(emailMessages).where(eq(emailMessages.id, m.id))
    expect(moved.contactId).toBe(a)
    expect((await adminDb.select().from(eventPeople).where(eq(eventPeople.contactId, a))).map(e => e.status)).toEqual(['present'])

    const u = await withUserDb(owner.userId, tx => undoBulkOperation(tx, owner, r.data.operationId))
    if (!u.ok) throw new Error(u.error)
    expect(await subscriptionOf(a)).toEqual(['subscribed'])
    expect((await adminDb.select().from(emailMessages).where(eq(emailMessages.id, m.id)))[0].contactId).toBe(b)
    expect((await adminDb.select().from(eventPeople).where(eq(eventPeople.contactId, a))).map(e => e.status)).toEqual(['invited'])
  })

  test('a subscription only of the other person moves over; a pending one does not beat a confirmed one', async () => {
    const [{ id: other }] = await adminDb.insert(mailingLists).values({ accountId, name: 'Offerte' }).returning({ id: mailingLists.id })
    const a = await person('Bruno', 'subscribed')
    const b = await person('Bruno2', 'pending')
    await adminDb.insert(listSubscriptions).values({ accountId, listId: other, contactId: b, status: 'subscribed', source: 'manual' })
    const r = await mergeContactsFor(owner, a, b)
    if (!r.ok) throw new Error(r.error)
    expect((await subscriptionOf(a)).sort()).toEqual(['subscribed', 'subscribed'])
  })

  test('the till role can merge (it edits contacts, orders and points) even without the email parts', async () => {
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, 'cassa')
    const cassa = { userId: u.userId, accountId, role: grantFor('cassa') }
    const a = await person('Carla', 'subscribed')
    const b = await person('Carla2', 'unsubscribed')
    expect(await mergeContactsFor(cassa, a, b)).toMatchObject({ ok: true })
    expect(await subscriptionOf(a)).toEqual(['unsubscribed'])
  })
})

describe('the rights of the person', () => {
  test('the export holds the lists, the emails received and the events', async () => {
    const a = await person('Dora', 'subscribed', 'present')
    await adminDb
      .insert(emailMessages)
      .values({ accountId, campaignId, contactId: a, toEmail: 'dora@example.com', kind: 'campaign', subject: 'Offerta', status: 'delivered', sentAt: new Date() })
    const r = await exportPersonFor(owner, a)
    if (!r.ok) throw new Error(r.error)
    const data = JSON.parse(r.data.json)
    expect(data.mailingList).toMatchObject([{ lista: 'Newsletter', stato: 'subscribed' }])
    expect(data.emailRicevute).toMatchObject([{ oggetto: 'Offerta', esito: 'delivered' }])
    expect(data.eventi).toMatchObject([{ evento: 'Fiera', stato: 'present' }])
  })

  test('a role that does not see lists, campaigns and events exports the person without them (decision of Simone, 2026-11-04)', async () => {
    const a = await person('Fabio', 'subscribed', 'present')
    await adminDb
      .insert(emailMessages)
      .values({ accountId, campaignId, contactId: a, toEmail: 'fabio@example.com', kind: 'campaign', subject: 'Offerta', status: 'delivered', sentAt: new Date() })
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, 'cassa')
    const r = await exportPersonFor({ userId: u.userId, accountId, role: grantFor('cassa') }, a)
    if (!r.ok) throw new Error(r.error)
    const data = JSON.parse(r.data.json)
    expect(data.persona.nome).toBe('Fabio')
    expect(data).not.toHaveProperty('mailingList')
    expect(data).not.toHaveProperty('emailRicevute')
    expect(data).not.toHaveProperty('eventi')
  })

  test('erasing removes subscriptions, emails and event presence; the campaign stays', async () => {
    const a = await person('Elena', 'subscribed', 'present')
    await adminDb.insert(emailMessages).values({ accountId, campaignId, contactId: a, toEmail: 'elena@example.com', kind: 'campaign', subject: 'x' })
    expect(await erasePersonFor(owner, a)).toMatchObject({ ok: true })
    expect(await adminDb.select().from(listSubscriptions).where(eq(listSubscriptions.contactId, a))).toEqual([])
    expect(await adminDb.select().from(emailMessages).where(eq(emailMessages.toEmail, 'elena@example.com'))).toEqual([])
    expect(await adminDb.select().from(eventPeople).where(eq(eventPeople.contactId, a))).toEqual([])
    expect(await adminDb.select().from(campaigns).where(eq(campaigns.id, campaignId))).toHaveLength(1)
  })
})
