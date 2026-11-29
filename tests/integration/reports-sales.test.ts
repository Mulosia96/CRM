import { beforeEach, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { contacts, deals, quotes, salesPipelines, salesStages } from '@/db/schema'
import { homeStats } from '@/features/home/stats'
import { grantFor, type RoleGrant } from '@/features/members/permissions'
import { createDealFor, moveDealFor } from '@/features/sales/deals'
import { createQuoteFor, markQuoteGivenFor, saveQuoteFor, answerQuoteFor } from '@/features/sales/quotes'
import { runReport } from '@/features/reports/run'
import type { ReportSpec } from '@/features/reports/spec'
import { DASHBOARD_TEMPLATES, templateTiles } from '@/features/reports/templates'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Plan tappa 7, Task 9: deals and quotes in the reports, the same numbers as the board and the start page.

let accountId: string
let owner: ServiceCtx
let staff: ServiceCtx
let anna: string
const stage = async (name: string) => {
  const [p] = await adminDb.select().from(salesPipelines).where(eq(salesPipelines.accountId, accountId))
  return (await adminDb.select().from(salesStages).where(eq(salesStages.pipelineId, p.id))).find(s => s.name === name)!.id
}
const run = (spec: ReportSpec, role: RoleGrant = grantFor('titolare')) => withUserDb(owner.userId, tx => runReport(tx, accountId, spec, { role }))
const number = (source: 'deals' | 'quotes', ready: string): ReportSpec => ({
  source,
  measure: { ready },
  split: [],
  period: { preset: 'tutto' },
  chart: { type: 'number' },
})

beforeEach(async () => {
  await resetDb()
  const o = (await createTestUser()).userId
  accountId = (await createTestAccount(o)).accountId
  owner = { userId: o, accountId, role: grantFor('titolare') }
  const s = await createTestUser()
  await memberWithRole(accountId, s.userId, 'collaboratore')
  staff = { userId: s.userId, accountId, role: grantFor('collaboratore') }
  const [c] = await adminDb
    .insert(contacts)
    .values({ accountId, firstName: 'Anna', address: { province: 'CA' } })
    .returning({ id: contacts.id })
  anna = c.id

  // Open: 1.000 € new (10%) and 3.000 € negotiating (70%). Won: 2.000 € by staff. Lost: 500 € for the price.
  await createDealFor(owner, { title: 'A', valueCents: 100000, contactId: anna })
  const b = await createDealFor(owner, { title: 'B', valueCents: 300000, contactId: anna })
  await moveDealFor(owner, b.ok ? b.data.id : '', await stage('In trattativa'))
  const w = await createDealFor(owner, { title: 'W', valueCents: 200000, ownerUserId: staff.userId })
  await moveDealFor(owner, w.ok ? w.data.id : '', await stage('Vinta'))
  const l = await createDealFor(owner, { title: 'L', valueCents: 50000 })
  await moveDealFor(owner, l.ok ? l.data.id : '', await stage('Persa'), 'Prezzo troppo alto')
})

test('open value, weighted value, win rate: the same as the board and the start page', async () => {
  expect((await run(number('deals', 'open_value'))).rows[0].value).toBe(4000)
  expect((await run(number('deals', 'weighted_value'))).rows[0].value).toBe(100 + 2100)
  expect((await run(number('deals', 'win_rate'))).rows[0].value).toBe(50)
  const home = await withUserDb(owner.userId, tx => homeStats(tx, accountId, owner.role, '30g', new Date(), { sales: true }))
  expect(home.kpis.find(k => k.key === 'openDeals')).toMatchObject({ value: 400000, count: 2 })
})

test('divided by stage, by owner (the email of the colleague) and by reason of loss', async () => {
  const byStage = await run({
    source: 'deals',
    measure: { ready: 'open_value' },
    split: [{ field: 'stage' }],
    period: { preset: 'tutto' },
    chart: { type: 'bar' },
  })
  expect(Object.fromEntries(byStage.rows.map(r => [r.labels[0], r.value]))).toMatchObject({ 'Nuovo contatto': 1000, 'In trattativa': 3000 })
  const byOwner = await run({ source: 'deals', measure: { ready: 'won' }, split: [{ field: 'owner' }], period: { preset: 'tutto' }, chart: { type: 'bar' } })
  const staffEmail = byOwner.rows.find(r => r.value === 1)!.labels[0]
  expect(staffEmail).toMatch(/@/)
  const lost = await run({
    source: 'deals',
    measure: { ready: 'lost' },
    split: [{ field: 'lost_reason' }],
    period: { preset: 'tutto' },
    chart: { type: 'bar' },
  })
  expect(lost.rows.find(r => r.labels[0] === 'Prezzo troppo alto')!.value).toBe(1)
})

test('quotes: accepted, rate and days to answer; drafts do not count', async () => {
  const make = async () => {
    const r = await createQuoteFor(owner, { contactId: anna })
    const id = r.ok ? r.data.id : ''
    await saveQuoteFor(owner, id, { lines: [{ name: 'Lavoro', quantity: 2, unitPriceCents: 5000, vatRate: 22 }] })
    return id
  }
  const a = await make()
  await markQuoteGivenFor(owner, a)
  await answerQuoteFor(owner, a, 'accepted')
  await adminDb
    .update(quotes)
    .set({ sentAt: new Date(Date.now() - 3 * 86_400_000) })
    .where(eq(quotes.id, a))
  await markQuoteGivenFor(owner, await make())
  await make() // a draft
  expect((await run(number('quotes', 'accepted'))).rows[0].value).toBe(1)
  expect((await run(number('quotes', 'acceptance_rate'))).rows[0].value).toBe(50)
  expect((await run(number('quotes', 'accepted_value'))).rows[0].value).toBe(100)
  const days = await run({
    source: 'quotes',
    measure: { op: 'avg', field: 'days_to_answer' },
    split: [],
    period: { preset: 'tutto' },
    chart: { type: 'number' },
  })
  expect(Math.round(days.rows[0].value)).toBe(3)
  const lines = await run({
    source: 'quote_lines',
    measure: { op: 'sum', field: 'amount' },
    split: [{ field: 'product' }],
    period: { preset: 'tutto' },
    chart: { type: 'bar' },
  })
  expect(lines.rows).toEqual([expect.objectContaining({ labels: ['Lavoro'], value: 200 })])
})

test('the cash desk sees no sales report; with the part off there is no "Trattative" dashboard', async () => {
  await expect(run(number('deals', 'open_value'), grantFor('cassa'))).rejects.toThrow()
  const t = DASHBOARD_TEMPLATES.find(x => x.key === 'trattative')!
  expect(templateTiles(t, { role: grantFor('titolare'), modules: { sales: false } })).toEqual([])
  expect(templateTiles(t, { role: grantFor('cassa'), modules: { sales: true } })).toEqual([])
  expect(templateTiles(t, { role: grantFor('titolare'), modules: { sales: true } })).toHaveLength(t.tiles.length)
  // Deleted deals are out.
  await adminDb.update(deals).set({ deletedAt: new Date() }).where(eq(deals.title, 'B'))
  expect((await run(number('deals', 'open_value'))).rows[0].value).toBe(1000)
})
