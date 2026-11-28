import { beforeEach, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { campaigns, companies, contacts, emailMessages, entityTags, orderLines, orders, tags } from '@/db/schema'
import { campaignReport } from '@/features/campaigns/report'
import { homeStats } from '@/features/home/stats'
import { grantFor, type RoleGrant } from '@/features/members/permissions'
import { saveSegmentFor } from '@/features/segments/service'
import { ReportError, runReport } from '@/features/reports/run'
import type { ReportSpec } from '@/features/reports/spec'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let accountId: string
let userId: string
const owner = grantFor('titolare')
const DAY = 86_400_000

beforeEach(async () => {
  await resetDb()
  userId = (await createTestUser()).userId
  accountId = (await createTestAccount(userId)).accountId
})

const run = (spec: unknown, role: RoleGrant = owner, now = new Date()) => withUserDb(userId, tx => runReport(tx, accountId, spec, { role, now }))

async function person(firstName: string, address: Record<string, string> = {}, extra: Partial<typeof contacts.$inferInsert> = {}) {
  const [c] = await adminDb
    .insert(contacts)
    .values({ accountId, firstName, address, ...extra })
    .returning({ id: contacts.id })
  return c.id
}
const order = (contactId: string, cents: number, at: Date, status: 'completed' | 'pending' = 'completed') =>
  adminDb
    .insert(orders)
    .values({ accountId, contactId, channel: 'banco', status, totalCents: cents, paidCents: cents, orderedAt: at })
    .returning({ id: orders.id })

const salesBy = (split: ReportSpec['split'], period: ReportSpec['period'] = { preset: 'tutto' }): ReportSpec => ({
  source: 'orders',
  measure: { op: 'sum', field: 'total' },
  split,
  period,
  chart: { type: split.length ? 'table' : 'number' },
})

describe('the numbers are the same as elsewhere', () => {
  test('sales of the last 30 days and the comparison, as on the start page', async () => {
    const anna = await person('Anna')
    await order(anna, 2000, new Date(Date.now() - 10 * DAY))
    await order(anna, 3000, new Date(Date.now() - 40 * DAY))
    await order(anna, 9900, new Date(Date.now() - 5 * DAY), 'pending')
    const now = new Date()
    const r = await run(salesBy([], { preset: '30g' }), owner, now)
    const home = await withUserDb(userId, tx => homeStats(tx, accountId, owner, '30g', now))
    const sales = home.kpis.find(k => k.key === 'sales')!
    expect(r.rows[0].value * 100).toBe(sales.value)
    expect((r.previous ?? 0) * 100).toBe(sales.previous)
    expect(r.unit).toBe('euro')
  })

  test('people in the bin are not counted', async () => {
    await person('Anna')
    await person('Bruno', {}, { deletedAt: new Date() })
    const r = await run({ source: 'contacts', measure: { op: 'count' }, split: [], chart: { type: 'number' } })
    expect(r.rows[0].value).toBe(1)
  })

  test('emails of a campaign: the same figures as its results', async () => {
    const sentAt = new Date(Date.now() - 3 * DAY)
    const [c] = await adminDb
      .insert(campaigns)
      .values({ accountId, name: 'Saldi', subject: 'x', blocks: [], status: 'sent', sentAt })
      .returning({ id: campaigns.id })
    const mail = async (name: string, m: Partial<typeof emailMessages.$inferInsert>) =>
      adminDb.insert(emailMessages).values({
        accountId,
        campaignId: c.id,
        contactId: await person(name),
        toEmail: `${name}@example.com`,
        kind: 'campaign',
        subject: 'x',
        status: 'delivered',
        sentAt,
        ...m,
      })
    const t = new Date(sentAt.getTime() + 3600_000)
    await mail('anna', { openedAt: t, firstClickAt: t, lastClickAt: t, clicks: 1 })
    await mail('bruno', { openedAt: t })
    await mail('carla', {})
    await mail('dario', { status: 'bounced' })
    await mail('elena', { status: 'skipped', sentAt: null })
    const rep = await withUserDb(userId, tx => campaignReport(tx, accountId, c.id, owner))
    const by = async (ready: string) =>
      (await run({ source: 'emails', measure: { ready }, split: [{ field: 'from' }], period: { preset: 'tutto' }, chart: { type: 'table' } })).rows.find(
        r => r.labels[0] === 'Saldi',
      )!.value
    expect(await by('sent')).toBe(rep.sent)
    expect(await by('delivered')).toBe(rep.delivered)
    expect(await by('opened')).toBe(rep.opened)
    expect(await by('clicked')).toBe(rep.clicked)
    expect((await by('click_rate')) / 100).toBeCloseTo(rep.clickRate, 5)
  })
})

describe('time', () => {
  test('an order at 00:30 of the 1st of November in Rome is in November', async () => {
    const anna = await person('Anna')
    await order(anna, 1000, new Date('2026-10-31T23:30:00Z')) // 00:30 of 1 November, Rome (UTC+1)
    await order(anna, 500, new Date('2026-10-31T22:30:00Z')) // 23:30 of 31 October, Rome
    const r = await run(salesBy([{ field: 'ordered_at', grain: 'month' }]))
    expect(r.rows.map(x => [x.keys[0], x.value])).toEqual([
      ['2026-10-01', 5],
      ['2026-11-01', 10],
    ])
    expect(r.rows.map(x => x.labels[0])).toEqual(['ottobre 2026', 'novembre 2026'])
  })

  test('weeks start on Monday in Rome, across the change of time', async () => {
    const anna = await person('Anna')
    await order(anna, 100, new Date('2026-10-25T00:30:00Z')) // Sunday 25 October, Rome: week of Monday 19
    await order(anna, 200, new Date('2026-10-25T23:30:00Z')) // Monday 26 October 00:30, Rome (UTC+1 after the change)
    const r = await run(salesBy([{ field: 'ordered_at', grain: 'week' }]))
    expect(r.rows.map(x => [x.keys[0], x.value])).toEqual([
      ['2026-10-19', 1],
      ['2026-10-26', 2],
    ])
  })

  test('a month without orders is a 0', async () => {
    const anna = await person('Anna')
    await order(anna, 1000, new Date('2026-01-15T12:00:00Z'))
    await order(anna, 1000, new Date('2026-04-15T12:00:00Z'))
    const r = await run(salesBy([{ field: 'ordered_at', grain: 'month' }]))
    expect(r.rows.map(x => x.value)).toEqual([10, 0, 0, 10])
  })

  test('the period of a dashboard replaces the one of the report', async () => {
    const anna = await person('Anna')
    await order(anna, 1000, new Date(Date.now() - 2 * DAY))
    await order(anna, 1000, new Date(Date.now() - 200 * DAY))
    const r = await withUserDb(userId, tx => runReport(tx, accountId, salesBy([]), { role: owner, period: { preset: '7g' } }))
    expect(r.rows[0].value).toBe(10)
  })
})

describe('divisions', () => {
  test('by region, from provinces written in any way', async () => {
    for (const [n, prov] of [
      ['a', 'mi'],
      ['b', 'Milano'],
      ['c', 'BERGAMO'],
      ['d', 'Roma'],
      ['e', 'Atlantide'],
    ])
      await person(n, { province: prov })
    await person('f')
    const r = await run({ source: 'contacts', measure: { op: 'count' }, split: [{ field: 'region' }], chart: { type: 'map' } })
    expect(Object.fromEntries(r.rows.map(x => [x.labels[0], x.value]))).toEqual({ Lazio: 1, Lombardia: 3, 'Senza regione': 2 })
    const p = await run({ source: 'contacts', measure: { op: 'count' }, split: [{ field: 'province' }], chart: { type: 'bar' } })
    expect(p.rows.find(x => x.keys[0] === 'MI')).toMatchObject({ labels: ['Milano'], value: 2 })
  })

  test('companies by bands of annual revenue × region (a pivot)', async () => {
    const co = (name: string, euro: number | null, province: string) =>
      adminDb.insert(companies).values({ accountId, name, annualRevenueCents: euro === null ? null : euro * 100, address: { province } })
    await co('A', 5_000, 'MI')
    await co('B', 20_000, 'MI')
    await co('C', 80_000, 'RM')
    await co('D', null, 'RM')
    const r = await run({
      source: 'companies',
      measure: { op: 'count' },
      split: [{ field: 'annual_revenue', bands: [10_000, 50_000] }, { field: 'region' }],
      chart: { type: 'pivot' },
    })
    expect(r.rows.map(x => [...x.labels, x.value])).toEqual([
      ['meno di 10.000 €', 'Lombardia', 1],
      ['10.000–50.000 €', 'Lombardia', 1],
      ['50.000 € e oltre', 'Lazio', 1],
      ['Non indicato', 'Lazio', 1],
    ])
  })

  test('by tag; products written in different ways are one', async () => {
    const anna = await person('Anna')
    const bruno = await person('Bruno')
    const [vip] = await adminDb.insert(tags).values({ accountId, name: 'VIP' }).returning({ id: tags.id })
    await adminDb.insert(entityTags).values({ accountId, tagId: vip.id, entityType: 'contact', entityId: anna })
    const r = await run({ source: 'contacts', measure: { op: 'count' }, split: [{ field: 'tag' }], chart: { type: 'bar' } })
    expect(r.rows.map(x => [x.labels[0], x.value])).toEqual([
      ['VIP', 1],
      ['Senza etichetta', 1],
    ])
    const [o] = await order(bruno, 3000, new Date())
    await adminDb.insert(orderLines).values([
      { accountId, orderId: o.id, name: 'pizza ', quantity: 2, unitPriceCents: 800, position: 0 },
      { accountId, orderId: o.id, name: 'Pizza', quantity: 1, unitPriceCents: 800, position: 1 },
      { accountId, orderId: o.id, name: 'Coca cola', quantity: 3, unitPriceCents: 250, position: 2 },
    ])
    const lines = await run({
      source: 'order_lines',
      measure: { op: 'sum', field: 'line_total' },
      split: [{ field: 'product' }],
      period: { preset: 'tutto' },
      chart: { type: 'bar' },
    })
    expect(lines.rows.map(x => [x.labels[0], x.value])).toEqual([
      ['Coca Cola', 7.5],
      ['Pizza', 24],
    ])
  })
})

describe('filters and rights', () => {
  test('a segment filters the orders of its people', async () => {
    const anna = await person('Anna', { city: 'Milano' })
    const bruno = await person('Bruno', { city: 'Roma' })
    await order(anna, 1000, new Date())
    await order(bruno, 5000, new Date())
    const seg = await saveSegmentFor(
      { userId, accountId, role: owner },
      {
        name: 'Milanesi',
        objectType: 'contact',
        kind: 'dynamic',
        definition: { match: 'all', conditions: [{ field: 'address.city', op: 'eq', value: 'milano' }] },
      },
    )
    if (!seg.ok) throw new Error(seg.error)
    const r = await run({ ...salesBy([]), filter: { segmentId: seg.data.id } })
    expect(r.rows[0].value).toBe(10)
    const g = await run({ ...salesBy([]), filter: { group: { match: 'all', conditions: [{ field: 'address.city', op: 'eq', value: 'roma' }] } } })
    expect(g.rows[0].value).toBe(50)
  })

  test('a role without orders.view gets no sales, not even through the server', async () => {
    await expect(run(salesBy([]), grantFor('marketing'))).rejects.toThrow(ReportError)
    await expect(
      run({ source: 'contacts', measure: { op: 'sum', field: 'spent' }, split: [], chart: { type: 'number' } }, grantFor('marketing')),
    ).rejects.toThrow('Il tuo ruolo non vede questi dati')
  })

  test('nothing to show is not an error', async () => {
    const r = await run(salesBy([{ field: 'ordered_at', grain: 'month' }]))
    expect(r.rows).toEqual([])
  })
})

describe('automations and lists', () => {
  test('people of an automation: the same as its results', async () => {
    const { automations, automationEnrollments } = await import('@/db/schema')
    const { automationReport } = await import('@/features/automations/report')
    const [au] = await adminDb.insert(automations).values({ accountId, name: 'Benvenuto', kind: 'sequence', trigger: {} }).returning({ id: automations.id })
    for (const [n, status] of [
      ['a', 'active'],
      ['b', 'done'],
      ['c', 'exited'],
    ] as const)
      await adminDb.insert(automationEnrollments).values({ accountId, automationId: au.id, contactId: await person(n), entryKey: 'once', status })
    const rep = await withUserDb(userId, tx => automationReport(tx, accountId, au.id, owner, 'all'))
    const by = async (measure: ReportSpec['measure']) =>
      (await run({ source: 'automations', measure, split: [{ field: 'automation' }], chart: { type: 'table' } })).rows[0].value
    expect(await by({ op: 'count' })).toBe(rep.entered)
    expect(await by({ ready: 'inside' })).toBe(rep.inside)
    expect(await by({ ready: 'done' })).toBe(rep.done)
  })
})
