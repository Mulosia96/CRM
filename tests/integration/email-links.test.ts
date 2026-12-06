import { beforeEach, describe, expect, test } from 'vitest'
import { and, desc, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { campaigns, consents, contacts, emailMessages, forms, listSubscriptions, mailingLists, timelineEvents } from '@/db/schema'
import { confirmToken, confirmSubscription, oneClickUnsubscribe, unsubscribeOptions } from '@/features/email/unsubscribe'
import { signToken } from '@/features/email/tokens'
import { GET as click } from '@/app/e/c/[token]/route'
import { GET as pixel } from '@/app/e/o/[token]/route'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let accountId: string
let anna: string
let offerte: string
let newsletter: string

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  const [c] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna', email: 'anna@example.com' }).returning({ id: contacts.id })
  anna = c.id
  await adminDb.insert(consents).values({ accountId, contactId: anna, purpose: 'email_marketing', status: 'granted', source: 'Banco', noticeText: 'x' })
  const lists = await adminDb
    .insert(mailingLists)
    .values([
      { accountId, name: 'Offerte' },
      { accountId, name: 'Newsletter' },
    ])
    .returning({ id: mailingLists.id })
  ;[offerte, newsletter] = lists.map(l => l.id)
  await adminDb.insert(listSubscriptions).values([
    { accountId, listId: offerte, contactId: anna, status: 'subscribed', source: 'manual' },
    { accountId, listId: newsletter, contactId: anna, status: 'subscribed', source: 'manual' },
  ])
})

async function sentMessage(audience: { lists: string[]; segments: string[] }) {
  const [camp] = await adminDb
    .insert(campaigns)
    .values({ accountId, name: 'Promo', subject: 'x', blocks: [], status: 'sent', audience: { ...audience, excludeLists: [], excludeSegments: [] } })
    .returning({ id: campaigns.id })
  const [m] = await adminDb
    .insert(emailMessages)
    .values({
      accountId,
      campaignId: camp.id,
      contactId: anna,
      toEmail: 'anna@example.com',
      kind: 'campaign',
      subject: 'x',
      status: 'sent',
      links: ['https://esempio.it/a', 'https://esempio.it/b'],
    })
    .returning({ id: emailMessages.id })
  return m.id
}

const params = (token: string) => ({ params: Promise.resolve({ token }) })
const row = async (id: string) => (await adminDb.select().from(emailMessages).where(eq(emailMessages.id, id)))[0]
const generalConsent = async () =>
  (
    await adminDb
      .select()
      .from(consents)
      .where(and(eq(consents.contactId, anna), eq(consents.purpose, 'email_marketing')))
      .orderBy(desc(consents.recordedAt))
  )[0].status

describe('clicks', () => {
  test('a click goes to the link of that email and is counted; the first click time stays', async () => {
    const id = await sentMessage({ lists: [offerte], segments: [] })
    const t = signToken({ m: id, l: 1, p: 'c' })
    const res = await click(new Request(`http://localhost/e/c/${t}`), params(t))
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://esempio.it/b')
    const first = (await row(id)).firstClickAt
    expect(await row(id)).toMatchObject({ clicks: 1 })
    await click(new Request(`http://localhost/e/c/${t}`), params(t))
    expect(await row(id)).toMatchObject({ clicks: 2, firstClickAt: first })
  })

  test('an index that was not in the email answers 404, never a free redirect', async () => {
    const id = await sentMessage({ lists: [offerte], segments: [] })
    const t = signToken({ m: id, l: 9, p: 'c' })
    expect((await click(new Request('http://localhost/e/c/x'), params(t))).status).toBe(404)
  })

  test('a tampered token answers 404', async () => {
    const id = await sentMessage({ lists: [offerte], segments: [] })
    const t = signToken({ m: id, l: 0, p: 'c' })
    const tampered = t.replace(/^./, c => (c === 'e' ? 'f' : 'e'))
    expect((await click(new Request('http://localhost/e/c/x'), params(tampered))).status).toBe(404)
    // an open token cannot be used as a click
    const open = signToken({ m: id, p: 'o' })
    expect((await click(new Request('http://localhost/e/c/x'), params(open))).status).toBe(404)
  })
})

test('the open pixel marks the email opened once and always answers a GIF', async () => {
  const id = await sentMessage({ lists: [offerte], segments: [] })
  const t = signToken({ m: id, p: 'o' })
  const res = await pixel(new Request('http://localhost/e/o/x'), params(t))
  expect(res.headers.get('content-type')).toBe('image/gif')
  const opened = (await row(id)).openedAt
  expect(opened).not.toBeNull()
  await pixel(new Request('http://localhost/e/o/x'), params(t))
  expect((await row(id)).openedAt).toEqual(opened)
  expect((await pixel(new Request('http://localhost/e/o/x'), params('non-valido'))).headers.get('content-type')).toBe('image/gif')
})

describe('unsubscribe', () => {
  test('the options show the lists of the person in that business', async () => {
    const id = await sentMessage({ lists: [offerte], segments: [] })
    const o = await unsubscribeOptions(signToken({ m: id, p: 'u' }))
    expect(o).toMatchObject({ business: 'Pizzeria Da Lucia', generalConsent: true })
    expect(o!.lists.map(l => l.name).sort()).toEqual(['Newsletter', 'Offerte'])
  })

  test('one click on a campaign to "Offerte" leaves only that list; the general consent stays', async () => {
    const id = await sentMessage({ lists: [offerte], segments: [] })
    await oneClickUnsubscribe(signToken({ m: id, p: 'u' }))
    const subs = await adminDb.select().from(listSubscriptions).where(eq(listSubscriptions.contactId, anna))
    expect(subs.find(s => s.listId === offerte)).toMatchObject({ status: 'unsubscribed', unsubscribedAt: expect.any(Date) })
    expect(subs.find(s => s.listId === newsletter)).toMatchObject({ status: 'subscribed' })
    expect(await generalConsent()).toBe('granted')
    expect((await row(id)).unsubscribedAt).not.toBeNull()
    const history = await adminDb
      .select()
      .from(timelineEvents)
      .where(and(eq(timelineEvents.entityId, anna), eq(timelineEvents.kind, 'list_unsubscribed')))
    expect(history).toHaveLength(1)
  })

  test('one click on a campaign sent only to segments takes away the general consent', async () => {
    const id = await sentMessage({ lists: [], segments: ['00000000-0000-0000-0000-000000000000'] })
    await oneClickUnsubscribe(signToken({ m: id, p: 'u' }))
    expect(await generalConsent()).toBe('revoked')
  })

  test('a token of another purpose is refused', async () => {
    const id = await sentMessage({ lists: [offerte], segments: [] })
    expect(await unsubscribeOptions(signToken({ m: id, p: 'c', l: 0 }))).toBeNull()
  })
})

describe('confirmation of a subscription from a form', () => {
  test('confirming turns "pending" into "subscribed" and records the consent with the text of the form', async () => {
    await adminDb.delete(consents).where(eq(consents.contactId, anna))
    const [form] = await adminDb
      .insert(forms)
      .values({ accountId, name: 'Iscrizione sito', items: [{ key: 'email', label: 'Email', required: false }], consentText: 'Voglio la newsletter della pizzeria' })
      .returning({ id: forms.id })
    const { token, hash } = confirmToken()
    const [sub] = await adminDb
      .update(listSubscriptions)
      .set({ status: 'pending', source: 'form', formId: form.id, confirmTokenHash: hash })
      .where(and(eq(listSubscriptions.contactId, anna), eq(listSubscriptions.listId, newsletter)))
      .returning({ id: listSubscriptions.id })
    expect(await confirmSubscription(token(sub.id))).toMatchObject({ ok: true, data: { list: 'Newsletter', already: false } })
    const [after] = await adminDb.select().from(listSubscriptions).where(eq(listSubscriptions.id, sub.id))
    expect(after).toMatchObject({ status: 'subscribed', subscribedAt: expect.any(Date), confirmTokenHash: null })
    const [c] = await adminDb.select().from(consents).where(eq(consents.contactId, anna))
    expect(c).toMatchObject({ status: 'granted', source: 'Modulo: Iscrizione sito', noticeText: 'Voglio la newsletter della pizzeria' })
    // the same link again: already confirmed, no second consent
    expect(await confirmSubscription(token(sub.id))).toMatchObject({ ok: true, data: { already: true } })
    expect(await adminDb.select().from(consents).where(eq(consents.contactId, anna))).toHaveLength(1)
  })

  test('an old link stops working after a new subscription from the form', async () => {
    const first = confirmToken()
    const second = confirmToken()
    const [sub] = await adminDb
      .update(listSubscriptions)
      .set({ status: 'pending', source: 'form', confirmTokenHash: second.hash })
      .where(and(eq(listSubscriptions.contactId, anna), eq(listSubscriptions.listId, newsletter)))
      .returning({ id: listSubscriptions.id })
    expect(await confirmSubscription(first.token(sub.id))).toMatchObject({ ok: false })
  })
})
