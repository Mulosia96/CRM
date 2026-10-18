import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { addContact, addSiteKey, createAccount, createUser, enrollContact } from './seed'

async function account(name: string) {
  const owner = await createUser()
  return (await createAccount(owner.userId, name)).accountId
}

const auth = (key: string) => ({ Authorization: `Bearer ${key}` })
const order = (externalId: string) => ({
  externalId,
  person: { name: 'Anna Rossi', phone: '345 123 4567' },
  lines: [{ name: 'Margherita', quantity: 2, unitPriceCents: 750 }],
  loyalty: { join: true, consentText: 'Acconsento alla raccolta punti' },
})

test('no key → 401, revoked key → 401', async ({ request }) => {
  const accountId = await account('Pizzeria A')
  const none = await request.get('/api/v1/loyalty/program')
  expect(none.status()).toBe(401)
  expect(await none.json()).toMatchObject({ code: 'unauthorized' })
  const revoked = await addSiteKey(accountId, { revoked: true })
  expect((await request.get('/api/v1/loyalty/program', { headers: auth(revoked) })).status()).toBe(401)
  const good = await addSiteKey(accountId)
  expect((await request.get('/api/v1/loyalty/program', { headers: auth(good) })).status()).toBe(200)
})

test('POST /api/v1/orders twice → 201 then 200, same orderId', async ({ request }) => {
  const key = await addSiteKey(await account('Pizzeria B'))
  const id = `web-${randomUUID()}`
  const first = await request.post('/api/v1/orders', { headers: auth(key), data: order(id) })
  const second = await request.post('/api/v1/orders', { headers: auth(key), data: order(id) })
  expect(first.status()).toBe(201)
  expect(second.status()).toBe(200)
  expect((await second.json()).orderId).toBe((await first.json()).orderId)
})

test('PATCH completed then GET status shows the points', async ({ request }) => {
  const key = await addSiteKey(await account('Pizzeria C'))
  const id = `web-${randomUUID()}`
  await request.post('/api/v1/orders', { headers: auth(key), data: order(id) })
  const patched = await request.patch(`/api/v1/orders/${id}`, { headers: auth(key), data: { status: 'completed' } })
  expect(patched.status()).toBe(200)
  const status = await request.get('/api/v1/loyalty/status?phone=%2B393451234567', { headers: auth(key) })
  expect(await status.json()).toMatchObject({ enrolled: true, points: 15 })
})

test('invalid body → 400 with an Italian message; unknown order → 404', async ({ request }) => {
  const key = await addSiteKey(await account('Pizzeria D'))
  const bad = await request.post('/api/v1/orders', { headers: auth(key), data: { ...order('x'), lines: [] } })
  expect(bad.status()).toBe(400)
  expect(await bad.json()).toMatchObject({ code: 'invalid', error: 'L’ordine ha bisogno di almeno una riga' })
  expect((await request.patch('/api/v1/orders/non-esiste', { headers: auth(key), data: { status: 'completed' } })).status()).toBe(404)
  const notJson = await request.post('/api/v1/contacts', { headers: { ...auth(key), 'Content-Type': 'application/json' }, data: '{rotto' })
  expect(notJson.status()).toBe(400)
})

test('body over 100 KB → 413', async ({ request }) => {
  const key = await addSiteKey(await account('Pizzeria E'))
  const res = await request.post('/api/v1/contacts', { headers: auth(key), data: { email: 'a@example.com', name: 'x'.repeat(110_000) } })
  expect(res.status()).toBe(413)
})

test('key of account A cannot read status of a person of account B', async ({ request }) => {
  const a = await account('Pizzeria A2')
  const b = await account('Pizzeria B2')
  const contactId = await addContact(b, { firstName: 'Bruno', phone: '+393471112222' })
  await enrollContact(b, contactId)
  const key = await addSiteKey(a)
  const res = await request.get('/api/v1/loyalty/status?phone=3471112222', { headers: auth(key) })
  expect(res.status()).toBe(200)
  expect(await res.json()).toEqual({ enrolled: false })
})

test('contacts and enroll endpoints answer', async ({ request }) => {
  const key = await addSiteKey(await account('Pizzeria F'))
  const c = await request.post('/api/v1/contacts', { headers: auth(key), data: { email: 'luca@example.com', consents: { email_marketing: true } } })
  expect(c.status()).toBe(200)
  expect(await c.json()).toMatchObject({ created: true })
  const e = await request.post('/api/v1/loyalty/enroll', { headers: auth(key), data: { email: 'luca@example.com', consentText: 'Acconsento' } })
  expect(await e.json()).toMatchObject({ enrolled: true })
})
