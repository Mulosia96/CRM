import { grantFor } from '@/features/members/permissions'
import { beforeEach, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import JSZip from 'jszip'
import { adminDb } from '@/db/admin'
import { auditLog, campaigns, emailMessages, eventPeople, events, listSubscriptions, mailingLists } from '@/db/schema'
import { createContactFor } from '@/features/contacts/service'
import { createRewardFor, enrollFor } from '@/features/loyalty/service'
import { placeOrderFor } from '@/features/orders/with-loyalty'
import { buildAccountExportFor, exportListFor } from '@/features/export/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
  await createContactFor(ctx, { firstName: 'Anna', email: 'anna@example.it', address: { city: 'Milano' } })
  await createContactFor(ctx, { firstName: 'Bruno', email: 'bruno@example.it', address: { city: 'Roma' } })
})

test('collaborator cannot export', async () => {
  const r = await exportListFor({ ...ctx, role: grantFor('collaboratore') }, { object: 'contact', format: 'csv' })
  expect(r).toMatchObject({ ok: false, code: 'forbidden' })
})

test('export respects the filter', async () => {
  const r = await exportListFor(ctx, {
    object: 'contact',
    format: 'csv',
    filter: { match: 'all', conditions: [{ field: 'address.city', op: 'eq', value: 'Milano' }] },
  })
  if (!r.ok) throw new Error(r.error)
  const text = new TextDecoder().decode(r.data.bytes)
  expect(text).toContain('Anna')
  expect(text).not.toContain('Bruno')
  expect(r.data.filename).toMatch(/^contatti-\d{4}-\d{2}-\d{2}\.csv$/)
})

test('chosen columns only', async () => {
  const r = await exportListFor(ctx, { object: 'contact', format: 'csv', columns: ['name', 'email'] })
  if (!r.ok) throw new Error(r.error)
  // ignoreBOM keeps the BOM in the decoded text, so the test sees the file as Excel does.
  const firstLine = new TextDecoder('utf-8', { ignoreBOM: true }).decode(r.data.bytes).split('\r\n')[0]
  expect(firstLine).toBe('﻿Nome;Email')
})

test('every export leaves a line in the audit log', async () => {
  await exportListFor(ctx, { object: 'contact', format: 'xlsx' })
  const rows = await adminDb.select().from(auditLog).where(eq(auditLog.accountId, ctx.accountId))
  expect(rows).toEqual([expect.objectContaining({ action: 'export', details: expect.objectContaining({ object: 'contact', rows: 2 }) })])
})

test('account zip has persone.csv and LEGGIMI.txt and no rows of other accounts', async () => {
  const other = await createTestUser()
  const otherCtx: ServiceCtx = { userId: other.userId, accountId: (await createTestAccount(other.userId)).accountId, role: grantFor('titolare') }
  await createContactFor(otherCtx, { firstName: 'Estraneo' })
  const r = await buildAccountExportFor(ctx)
  if (!r.ok) throw new Error(r.error)
  const zip = await JSZip.loadAsync(r.data.bytes)
  expect(Object.keys(zip.files)).toEqual(expect.arrayContaining(['persone.csv', 'aziende.csv', 'LEGGIMI.txt']))
  const people = await zip.file('persone.csv')!.async('string')
  expect(people).toContain('Anna')
  expect(people).not.toContain('Estraneo')
})

test('account zip contains ordini.csv and punti.csv', async () => {
  const c = await createContactFor(ctx, { firstName: 'Carla', email: 'carla@example.it' })
  if (!c.ok) throw new Error(c.error)
  await enrollFor(ctx, c.data.id, 'Raccolto di persona')
  await createRewardFor(ctx, { name: 'Bibita', cost: 15 })
  await placeOrderFor(ctx, { contactId: c.data.id, channel: 'banco', lines: [{ name: 'Margherita', quantity: 2, unitPriceCents: 650 }], status: 'completed' })
  const r = await buildAccountExportFor(ctx)
  if (!r.ok) throw new Error(r.error)
  const zip = await JSZip.loadAsync(r.data.bytes)
  for (const f of ['ordini.csv', 'righe-ordini.csv', 'punti.csv', 'tessere.csv', 'premi.csv']) expect(zip.file(f), f).not.toBeNull()
  expect(await zip.file('ordini.csv')!.async('string')).toContain('13,00')
  expect(await zip.file('righe-ordini.csv')!.async('string')).toContain('Margherita')
  expect(await zip.file('punti.csv')!.async('string')).toContain(';13;')
  expect(await zip.file('premi.csv')!.async('string')).toContain('Bibita')
  expect(await zip.file('LEGGIMI.txt')!.async('string')).toContain('ordini.csv')
})

test('account zip contains the mailing lists, the campaigns and the events', async () => {
  const c = await createContactFor(ctx, { firstName: 'Dora', email: 'dora@example.it' })
  if (!c.ok) throw new Error(c.error)
  const [list] = await adminDb.insert(mailingLists).values({ accountId: ctx.accountId, name: 'Newsletter' }).returning({ id: mailingLists.id })
  await adminDb.insert(listSubscriptions).values({ accountId: ctx.accountId, listId: list.id, contactId: c.data.id, status: 'subscribed', source: 'manual' })
  const [camp] = await adminDb
    .insert(campaigns)
    .values({ accountId: ctx.accountId, name: 'Promo di ottobre', subject: 'Offerta', blocks: [], status: 'sent' })
    .returning({ id: campaigns.id })
  await adminDb
    .insert(emailMessages)
    .values({ accountId: ctx.accountId, campaignId: camp.id, contactId: c.data.id, toEmail: 'dora@example.it', kind: 'campaign', subject: 'Offerta', status: 'delivered' })
  const [ev] = await adminDb
    .insert(events)
    .values({ accountId: ctx.accountId, name: 'Fiera di Cagliari', type: 'live', startsOn: '2026-11-20', endsOn: '2026-11-22' })
    .returning({ id: events.id })
  await adminDb.insert(eventPeople).values({ accountId: ctx.accountId, eventId: ev.id, contactId: c.data.id, status: 'present' })
  const r = await buildAccountExportFor(ctx)
  if (!r.ok) throw new Error(r.error)
  const zip = await JSZip.loadAsync(r.data.bytes)
  const file = (name: string) => zip.file(name)!.async('string')
  expect(await file('mailing-list.csv')).toContain('Newsletter')
  expect(await file('iscrizioni.csv')).toContain(`${list.id};${c.data.id};subscribed`)
  expect(await file('campagne.csv')).toContain('Promo di ottobre')
  expect(await file('email-inviate.csv')).toContain('dora@example.it')
  expect(await file('eventi.csv')).toContain('Fiera di Cagliari')
  expect(await file('partecipanti-eventi.csv')).toContain(`${ev.id};${c.data.id};present`)
  expect(await file('LEGGIMI.txt')).toContain('partecipanti-eventi.csv')
})
