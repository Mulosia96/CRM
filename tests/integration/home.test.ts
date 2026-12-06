import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { accountOccasions, campaigns, contacts, loyaltyCards, orders } from '@/db/schema'
import { createCompanyFor } from '@/features/companies/service'
import { createContactFor } from '@/features/contacts/service'
import { recordConsentFor } from '@/features/gdpr/consents'
import { homeStats, type Period } from '@/features/home/stats'
import type { RoleGrant } from '@/features/members/permissions'
import { saveSegmentFor } from '@/features/segments/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb, testVat } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

async function contact(name: string) {
  const r = await createContactFor(ctx, { firstName: name })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

const DAY = 86_400_000
const daysAgo = (n: number) => new Date(Date.now() - n * DAY)
const stats = (period: Period = '30g', role: RoleGrant = ctx.role) => withUserDb(ctx.userId, tx => homeStats(tx, ctx.accountId, role, period))
const kpi = (s: Awaited<ReturnType<typeof stats>>, key: string) => s.kpis.find(k => k.key === key)
const order = (contactId: string, cents: number, at: Date, status: 'completed' | 'pending' = 'completed') =>
  adminDb.insert(orders).values({ accountId: ctx.accountId, contactId, channel: 'banco', status, totalCents: cents, paidCents: cents, orderedAt: at })

/** Today in Rome as {year, month, day, weekday 1=Mon..7=Sun}. */
function romeToday(d = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
      .formatToParts(d)
      .map(p => [p.type, p.value]),
  )
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday) + 1
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), weekday }
}

test('30 giorni: sales of the period and of the 30 days before', async () => {
  const anna = await contact('Anna')
  await order(anna, 2000, daysAgo(10))
  await order(anna, 3000, daysAgo(40))
  await order(anna, 9900, daysAgo(5), 'pending')
  expect(kpi(await stats('30g'), 'sales')).toEqual({ key: 'sales', value: 2000, previous: 3000 })
})

test('anno: the last 12 months against the 12 before', async () => {
  const anna = await contact('Anna')
  await order(anna, 2000, daysAgo(10))
  await order(anna, 3000, daysAgo(40))
  await order(anna, 1000, daysAgo(400))
  expect(kpi(await stats('anno'), 'sales')).toEqual({ key: 'sales', value: 5000, previous: 1000 })
})

test('oggi: a contact created at 00:30 today (Rome) counts, one at 23:30 yesterday does not', async () => {
  const id = await contact('Anna')
  await adminDb
    .update(contacts)
    .set({ createdAt: sql`(date_trunc('day', now() at time zone 'Europe/Rome') + interval '30 minutes') at time zone 'Europe/Rome'` })
    .where(eq(contacts.id, id))
  const old = await contact('Bruno')
  await adminDb
    .update(contacts)
    .set({ createdAt: sql`(date_trunc('day', now() at time zone 'Europe/Rome') - interval '30 minutes') at time zone 'Europe/Rome'` })
    .where(eq(contacts.id, old))
  expect(kpi(await stats('oggi'), 'newContacts')?.value).toBe(1)
})

test('weekly has 8 weeks, the last one starting on Monday in Rome', async () => {
  const anna = await contact('Anna')
  await order(anna, 1200, new Date())
  const s = await stats()
  expect(s.weekly).toHaveLength(8)
  const t = romeToday()
  const monday = new Date(Date.UTC(t.year, t.month - 1, t.day - (t.weekday - 1)))
  expect(s.weekly[7].weekStart).toBe(monday.toISOString().slice(0, 10))
  expect(s.weekly[7].value).toBe(1200)
  expect(s.weekly[0].weekStart).toBe(new Date(monday.getTime() - 7 * 7 * DAY).toISOString().slice(0, 10))
})

test('birthdays of today (Rome) are counted, yesterday not', async () => {
  const t = romeToday()
  const y = romeToday(new Date(Date.now() - DAY))
  const a = await contact('Anna')
  const b = await contact('Bruno')
  await adminDb.insert(loyaltyCards).values([
    { accountId: ctx.accountId, contactId: a, enrolledVia: 'cassa', birthdayDay: t.day, birthdayMonth: t.month },
    { accountId: ctx.accountId, contactId: b, enrolledVia: 'cassa', birthdayDay: y.day, birthdayMonth: y.month },
  ])
  expect((await stats()).todo.find(i => i.key === 'birthdaysToday')).toMatchObject({ count: 1, href: '/fedelta#compleanni' })
})

test('lapsed: last completed order 60–365 days ago', async () => {
  const gone = await contact('Anna')
  await order(gone, 1000, daysAgo(70))
  const back = await contact('Bruno')
  await order(back, 1000, daysAgo(70))
  await order(back, 1000, daysAgo(10))
  const lapsed = (await stats()).todo.find(i => i.key === 'lapsed')
  expect(lapsed?.count).toBe(1)
  expect(lapsed?.href).toMatch(/^\/contatti\?filtro=/)
  expect(decodeURIComponent(lapsed!.href)).toContain('orders.last_date')
})

test('pending orders link to the orders to complete', async () => {
  const anna = await contact('Anna')
  await order(anna, 1000, new Date(), 'pending')
  expect((await stats()).todo.find(i => i.key === 'pendingOrders')).toEqual({ key: 'pendingOrders', count: 1, href: '/ordini?stato=pending' })
})

test('a desk-only role (no orders.view) sees no sales and no orders to complete', async () => {
  const anna = await contact('Anna')
  await order(anna, 5000, new Date())
  await order(anna, 1000, new Date(), 'pending')
  const deskOnly = { ...grantFor('sola_lettura'), preset: null, permissions: { contacts: ['view'], loyalty_desk: ['view', 'edit'] } } as RoleGrant
  const s = await stats('30g', deskOnly)
  expect(s.kpis.map(k => k.key)).not.toContain('sales')
  expect(s.weeklyOf).toBe('newContacts')
  expect(s.todo.map(i => i.key)).not.toContain('pendingOrders')
  expect(s.todo.map(i => i.key)).not.toContain('lapsed')
})

test('marketing: no sales figure, the chart counts new contacts', async () => {
  const anna = await contact('Anna')
  await contact('Bruno')
  await order(anna, 5000, new Date())
  const s = await stats('30g', grantFor('marketing'))
  expect(s.kpis.map(k => k.key)).not.toContain('sales')
  expect(s.todo.map(i => i.key)).not.toContain('pendingOrders')
  expect(s.weekly[7].value).toBe(2)
})

test('members and consents are totals compared with the start of the period', async () => {
  const a = await contact('Anna')
  const b = await contact('Bruno')
  await adminDb.insert(loyaltyCards).values([
    { accountId: ctx.accountId, contactId: a, enrolledVia: 'cassa', enrolledAt: daysAgo(50) },
    { accountId: ctx.accountId, contactId: b, enrolledVia: 'cassa', enrolledAt: daysAgo(3) },
  ])
  await recordConsentFor(ctx, a, 'email_marketing', 'granted', 'Modulo')
  const s = await stats('30g')
  expect(kpi(s, 'members')).toEqual({ key: 'members', value: 2, previous: 1 })
  expect(kpi(s, 'consenting')).toEqual({ key: 'consenting', value: 1, previous: 0 })
})

test('contacts in the trash do not count; totals, sources and segments as before', async () => {
  await contact('Anna')
  await contact('Bruno')
  const gone = await contact('Carla')
  await adminDb.update(contacts).set({ deletedAt: new Date() }).where(eq(contacts.id, gone))
  await createCompanyFor(ctx, { name: 'Rossi srl', vatNumber: testVat(5) })
  await saveSegmentFor(ctx, { name: 'Tutti', objectType: 'contact', kind: 'dynamic', definition: { match: 'all', conditions: [] } })
  const s = await stats()
  expect(s).toMatchObject({ contacts: 2, companies: 1 })
  expect(s.sources).toEqual([{ source: 'manual', count: 2 }])
  expect(s.segments).toEqual([expect.objectContaining({ name: 'Tutti', count: 2 })])
})

describe('the reminders of campaigns and occasions', () => {
  // 6 November 2026, 10:00 in Rome: Black Friday (27 November) is 21 days away.
  const now = new Date('2026-11-06T09:00:00Z')
  const modules = { orders: true, loyalty: true, campaigns: true, events: false }
  const at = (role: RoleGrant = ctx.role, m = modules) => withUserDb(ctx.userId, tx => homeStats(tx, ctx.accountId, role, '30g', now, m))
  const campaign = (status: 'scheduled' | 'draft', scheduledAt: Date) =>
    adminDb.insert(campaigns).values({ accountId: ctx.accountId, name: 'Promo', subject: 'x', blocks: [], status, scheduledAt })

  test('a campaign scheduled today at 18:00 in Rome', async () => {
    await campaign('scheduled', new Date('2026-11-06T17:00:00Z'))
    await campaign('scheduled', new Date('2026-11-07T17:00:00Z'))
    await campaign('draft', new Date('2026-11-06T18:00:00Z'))
    expect((await at()).todo.find(i => i.key === 'scheduledToday')).toEqual({ key: 'scheduledToday', count: 1, href: '/campagne?stato=scheduled', detail: '18:00' })
    expect((await at(grantFor('cassa'))).todo.map(i => i.key)).not.toContain('scheduledToday')
  })

  test('the next occasion within 21 days, with the recurring dates of the business', async () => {
    const o = (await at()).todo.find(i => i.key === 'occasions')
    expect(o).toEqual({ key: 'occasions', count: 1, href: '/eventi#occasioni', detail: 'Black Friday', daysLeft: 21 })
    await adminDb.insert(accountOccasions).values({ accountId: ctx.accountId, name: 'Anniversario', month: 11, day: 15 })
    expect((await at()).todo.find(i => i.key === 'occasions')).toMatchObject({ count: 2, detail: 'Anniversario', daysLeft: 9 })
    expect((await at(grantFor('cassa'))).todo.map(i => i.key)).not.toContain('occasions')
    expect((await at(ctx.role, { ...modules, campaigns: false })).todo.map(i => i.key)).not.toContain('occasions')
  })
})
