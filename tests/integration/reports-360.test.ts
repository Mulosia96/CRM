import { beforeEach, expect, test } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { contacts, eventPeople, events, forms, orderLines, orders, quoteLines, quotes, tasks, timelineEvents } from '@/db/schema'
import { grantFor, type RoleGrant } from '@/features/members/permissions'
import { runReport } from '@/features/reports/run'
import { myTaskNumbers } from '@/features/tasks/service'
import type { ReportSpec } from '@/features/reports/spec'
import { createTestAccount, createTestUser, resetDb } from './helpers'

// Plan tappa 12, Task 1: the new sources of the reports (events, tasks, stages with the estimated past, forms,
// products from orders and accepted quotes, products bought together) and the "only" and "top" of a report.

let accountId: string
let ownerId: string
let old: string
let fresh: string
const all = { preset: 'tutto' } as const
const run = (spec: ReportSpec, o: { role?: RoleGrant; modules?: Record<string, boolean> } = {}) =>
  withUserDb(ownerId, tx => runReport(tx, accountId, spec, { role: o.role ?? grantFor('titolare'), modules: o.modules as never }))
const noTasks = (): RoleGrant => {
  const g = grantFor('marketing')
  const permissions = { ...g.permissions }
  delete permissions.tasks
  return { ...g, owner: false, permissions }
}
const byKey = (rows: { keys: (string | null)[]; value: number }[]) => Object.fromEntries(rows.map(r => [String(r.keys[0]), r.value]))

const order = async (contactId: string, at: string, lines: [string, number, number][]) => {
  const total = lines.reduce((s, [, q, p]) => s + q * p, 0)
  const [o] = await adminDb
    .insert(orders)
    .values({ accountId, contactId, channel: 'banco', status: 'completed', totalCents: total, paidCents: total, orderedAt: new Date(at) })
    .returning({ id: orders.id })
  await adminDb.insert(orderLines).values(lines.map(([name, quantity, unitPriceCents]) => ({ accountId, orderId: o.id, name, quantity, unitPriceCents })))
}

beforeEach(async () => {
  await resetDb()
  ownerId = (await createTestUser()).userId
  accountId = (await createTestAccount(ownerId)).accountId
  // An old customer, already "Cliente fedele" when the stages came (the backfill wrote it without history).
  const [o] = await adminDb
    .insert(contacts)
    .values({ accountId, firstName: 'Olga', stage: 'loyal', createdAt: new Date('2026-01-10T10:00:00Z') })
    .returning({ id: contacts.id })
  old = o.id
  await order(old, '2026-03-01T10:00:00Z', [
    ['Caffè', 2, 150],
    ['Torta', 1, 2000],
  ])
  await order(old, '2026-05-01T10:00:00Z', [['Caffè', 1, 150]])
  await order(old, '2026-07-01T10:00:00Z', [['Caffè', 3, 150]])
  // A new person, with the history written: lead, then customer.
  const [f] = await adminDb.insert(contacts).values({ accountId, firstName: 'Franco' }).returning({ id: contacts.id })
  fresh = f.id
  await adminDb.update(contacts).set({ stage: 'customer' }).where(eq(contacts.id, fresh))
})

test('stages: the estimated past and the logged history, each move once, with the typical time', async () => {
  const moves = await run({ source: 'stages', measure: { op: 'count' }, split: [{ field: 'move' }], period: all, chart: { type: 'table' } })
  expect(byKey(moves.rows)).toEqual({ 'new>lead': 2, 'lead>customer': 2, 'customer>loyal': 1 })
  expect(moves.rows.find(r => r.keys[0] === 'lead>customer')!.labels[0]).toBe('Lead → Cliente')

  const estimated = await run({ source: 'stages', measure: { op: 'count' }, split: [{ field: 'estimated' }], period: all, chart: { type: 'table' } })
  expect(byKey(estimated.rows)).toEqual({ true: 3, false: 2 })

  // Olga: 50 days as a lead; Franco: a moment. The typical time is the median.
  const typical = await run({ source: 'stages', measure: { ready: 'typical_days' }, split: [{ field: 'move' }], period: all, chart: { type: 'table' } })
  expect(byKey(typical.rows)['lead>customer']).toBeCloseTo(25, 1)
  expect(byKey(typical.rows)['customer>loyal']).toBeCloseTo(122, 1)

  const rate = await run({ source: 'stages', measure: { ready: 'customer_rate' }, split: [], period: all, chart: { type: 'number' } })
  expect(rate.rows[0].value).toBe(100)

  // Olga has been "Cliente fedele" since July.
  const still = await run({ source: 'contacts', measure: { op: 'count' }, split: [{ field: 'stage_days', bands: [30, 90] }], period: all, chart: { type: 'bar' } })
  expect(byKey(still.rows)).toMatchObject({ '0': 1, '2': 1 })
})

test('stages of an account are not seen from another', async () => {
  const other = (await createTestUser()).userId
  await createTestAccount(other)
  const [{ n }] = (await withUserDb(other, tx => tx.execute(sql`select count(*)::int as n from public.stage_moves(${accountId})`))) as unknown as { n: number }[]
  expect(n).toBe(0)
})

test('events: registered, present and the presence; "only" keeps one event', async () => {
  const [fiera] = await adminDb.insert(events).values({ accountId, name: 'Fiera', type: 'live', startsOn: '2026-10-01', endsOn: '2026-10-02' }).returning()
  const [serata] = await adminDb.insert(events).values({ accountId, name: 'Serata', type: 'live', startsOn: '2026-11-01', endsOn: '2026-11-01' }).returning()
  const [c3] = await adminDb.insert(contacts).values({ accountId, firstName: 'Carla', source: 'event' }).returning({ id: contacts.id })
  await adminDb.insert(eventPeople).values([
    { accountId, eventId: fiera.id, contactId: old, status: 'invited' },
    { accountId, eventId: fiera.id, contactId: fresh, status: 'registered' },
    { accountId, eventId: fiera.id, contactId: c3.id, status: 'present' },
    { accountId, eventId: serata.id, contactId: old, status: 'present' },
  ])
  const number = (ready: string, only?: string[]) =>
    run({ source: 'events', measure: { ready }, split: [], period: all, chart: { type: 'number' }, ...(only ? { only: { field: 'event', values: only } } : {}) })
  expect((await number('registered', ['Fiera'])).rows[0].value).toBe(2)
  expect((await number('presence_rate', ['Fiera'])).rows[0].value).toBe(50)
  expect((await number('present')).rows[0].value).toBe(2)
  expect((await number('new_people')).rows[0].value).toBe(1)
})

test('tasks: to do, late, on time; by who they are assigned to', async () => {
  const day = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10)
  await adminDb.insert(tasks).values([
    { accountId, title: 'Fatta in tempo', assignedUserId: ownerId, dueOn: day(1), status: 'done', doneAt: new Date() },
    { accountId, title: 'In ritardo', assignedUserId: ownerId, dueOn: day(-2) },
    { accountId, title: 'Senza scadenza' },
  ])
  const n = async (ready: string) => (await run({ source: 'tasks', measure: { ready }, split: [], period: all, chart: { type: 'number' } })).rows[0].value
  expect(await n('open')).toBe(2)
  expect(await n('late')).toBe(1)
  expect(await n('done')).toBe(1)
  expect(await n('on_time_rate')).toBe(100)
  const who = await run({ source: 'tasks', measure: { ready: 'open' }, split: [{ field: 'assignee' }], period: all, chart: { type: 'bar' } })
  expect(who.rows.find(r => r.keys[0] === 'Nessuno')!.value).toBe(1)
  expect(who.rows.find(r => r.keys[0]?.includes('@'))!.value).toBe(1)
  // Each person sees their own numbers on the Attività page (choice 4A).
  expect(await withUserDb(ownerId, tx => myTaskNumbers(tx, accountId, ownerId))).toEqual({ open: 1, late: 1, doneWeek: 1 })
  // A role without the tasks of the team does not get this source.
  await expect(run({ source: 'tasks', measure: { ready: 'open' }, split: [], period: all, chart: { type: 'number' } }, { role: noTasks() })).rejects.toThrow(
    /ruolo/,
  )
})

test('forms: submissions, and the people a form brought in', async () => {
  const [form] = await adminDb.insert(forms).values({ accountId, name: 'Contatti', items: [{ key: 'name', label: 'Nome e cognome', required: false }, { key: 'email', label: 'Email', required: false }] }).returning()
  await adminDb.insert(timelineEvents).values([
    { accountId, entityType: 'contact', entityId: fresh, kind: 'form', data: { formId: form.id, formName: 'Contatti' } },
    { accountId, entityType: 'contact', entityId: old, kind: 'form', data: { formId: form.id, formName: 'Contatti' } },
  ])
  const n = async (ready?: string) =>
    (await run({ source: 'forms', measure: ready ? { ready } : { op: 'count' }, split: [], period: all, chart: { type: 'number' } })).rows[0].value
  expect(await n()).toBe(2)
  expect(await n('new_people')).toBe(1)
  const byForm = await run({ source: 'forms', measure: { op: 'count' }, split: [{ field: 'form' }], period: all, chart: { type: 'bar' } })
  expect(byKey(byForm.rows)).toEqual({ Contatti: 2 })
})

test('products: orders and accepted quotes, the first N, a module off; products bought together', async () => {
  const [q] = await adminDb
    .insert(quotes)
    .values({ accountId, contactId: fresh, status: 'accepted', number: 1, year: 2026, sentAt: new Date('2026-09-01'), answeredAt: new Date('2026-09-03') })
    .returning()
  await adminDb.insert(quoteLines).values({ accountId, quoteId: q.id, name: 'Torta', quantity: '4', unitPriceCents: 2000 })
  const sold = await run({ source: 'products', measure: { ready: 'sold' }, split: [{ field: 'product' }], period: all, chart: { type: 'bar' } })
  expect(byKey(sold.rows)).toEqual({ Caffè: 6, Torta: 5 })
  const first = await run({ source: 'products', measure: { ready: 'revenue' }, split: [{ field: 'product' }], top: 1, period: all, chart: { type: 'bar' } })
  expect(first.rows.map(r => [r.keys[0], r.value])).toEqual([['Torta', 100]])
  const quotesOnly = await run(
    { source: 'products', measure: { ready: 'customers' }, split: [{ field: 'origin' }], period: all, chart: { type: 'bar' } },
    { modules: { orders: false, sales: true } },
  )
  expect(byKey(quotesOnly.rows)).toEqual({ quote: 1 })
  const pairs = await run({ source: 'product_pairs', measure: { ready: 'orders' }, split: [{ field: 'pair' }], period: all, chart: { type: 'bar' } })
  expect(byKey(pairs.rows)).toEqual({ 'Caffè + Torta': 1 })
})

test('emails: by kind of campaign, day and hour (no emails: no rows, no error)', async () => {
  for (const field of ['campaign_kind', 'weekday', 'hour'])
    expect((await run({ source: 'emails', measure: { ready: 'complaint_rate' }, split: [{ field }], period: all, chart: { type: 'bar' } })).rows).toEqual([])
  const companies = await run({ source: 'companies', measure: { op: 'count' }, split: [{ field: 'name' }], top: 10, period: all, chart: { type: 'bar' } })
  expect(companies.rows).toEqual([])
})
