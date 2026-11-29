import { sql } from 'drizzle-orm'
import { beforeAll, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { grantFor } from '@/features/members/permissions'
import { runReport } from '@/features/reports/run'
import { listDeals, loadBoard } from '@/features/sales/deals'
import { listPipelines } from '@/features/sales/pipelines'
import { listQuotes } from '@/features/sales/quotes'
import { searchAll } from '@/features/search/search'
import { createTestAccount, createTestUser, resetDb } from './helpers'

// Speed of sales (plan tappa 7, Task 12): 2.000 open deals and 5.000 quotes, board and lists under 1 second.

let accountId: string
let userId: string
const owner = grantFor('titolare')

beforeAll(async () => {
  await resetDb()
  userId = (await createTestUser()).userId
  accountId = (await createTestAccount(userId)).accountId
  await adminDb.execute(sql`
    insert into public.contacts (account_id, first_name, last_name, email)
    select ${accountId}, 'Cliente', 'N' || g, 'c' || g || '@example.com' from generate_series(1, 2000) g`)
  await adminDb.execute(sql`
    insert into public.deals (account_id, pipeline_id, stage_id, title, value_cents, owner_user_id, contact_id, stage_changed_at)
    select ${accountId}, s.pipeline_id, s.id, 'Trattativa ' || c.last_name, (random() * 1000000)::int, ${userId}, c.id, now() - (random() * 90 || ' days')::interval
    from public.contacts c
    cross join lateral (
      select st.id, st.pipeline_id from public.sales_stages st
      where st.account_id = ${accountId} and st.kind = 'open'
      order by st.position offset (abs(hashtext(c.id::text)) % 3) limit 1
    ) s
    where c.account_id = ${accountId}`)
  await adminDb.execute(sql`
    insert into public.quotes (account_id, deal_id, contact_id, year, number, status, title, valid_until, taxable_cents, total_cents, sent_at)
    select d.account_id, d.id, d.contact_id, 2026, row_number() over (), (array['sent','accepted','rejected','expired','draft'])[1 + g % 5],
      'Preventivo ' || g, current_date + 30, 10000 * g, 12200 * g, now() - (g % 60 || ' days')::interval
    from public.deals d, generate_series(1, 3) g
    where d.account_id = ${accountId}
    limit 5000`)
  await adminDb.execute(sql`update public.quotes set number = null, year = null, sent_at = null where account_id = ${accountId} and status = 'draft'`)
  for (const t of ['contacts', 'deals', 'quotes']) await adminDb.execute(sql.raw(`analyze public.${t}`))
}, 120_000)

async function timed<T>(fn: Parameters<typeof withUserDb<T>>[1]) {
  const started = performance.now()
  const r = await withUserDb(userId, fn)
  return { r, ms: performance.now() - started }
}

describe('2.000 open deals and 5.000 quotes', () => {
  test('the board under 1 second', { timeout: 20_000 }, async () => {
    const [pipeline] = await withUserDb(userId, tx => listPipelines(tx, accountId))
    const { r, ms } = await timed(tx => loadBoard(tx, accountId, pipeline))
    expect(r.filter(c => c.stage.kind === 'open').reduce((s, c) => s + c.count, 0)).toBe(2000)
    expect(ms).toBeLessThan(1000)
  })

  test('the deals table under 1 second', { timeout: 20_000 }, async () => {
    const [pipeline] = await withUserDb(userId, tx => listPipelines(tx, accountId))
    const { r, ms } = await timed(tx => listDeals(tx, accountId, pipeline.id, { q: 'N1' }))
    expect(r.length).toBeGreaterThan(100)
    const all = await timed(tx => listDeals(tx, accountId, pipeline.id))
    expect(all.r).toHaveLength(2000)
    expect(Math.max(ms, all.ms)).toBeLessThan(1000)
  })

  test('the quotes list, all and by status, under 1 second', { timeout: 20_000 }, async () => {
    const all = await timed(tx => listQuotes(tx, accountId))
    const sent = await timed(tx => listQuotes(tx, accountId, { status: 'sent' }))
    expect(all.r).toHaveLength(200)
    expect(sent.r.every(q => q.status === 'sent')).toBe(true)
    expect(Math.max(all.ms, sent.ms)).toBeLessThan(1000)
  })

  test('search and the sales dashboard numbers under 1 second', { timeout: 20_000 }, async () => {
    const s = await timed(tx => searchAll(tx, accountId, 'N19', owner, { sales: true }))
    expect(s.r.some(x => x.type === 'deal')).toBe(true)
    const modules = { loyalty: true, orders: true, sales: true, campaigns: true, events: true }
    const r = await timed(tx =>
      runReport(
        tx,
        accountId,
        { source: 'deals', measure: { ready: 'weighted_value' }, split: [{ field: 'stage' }], chart: { type: 'bar' } },
        { role: owner, modules },
      ),
    )
    expect(r.r.rows.length).toBeGreaterThan(0)
    expect(Math.max(s.ms, r.ms)).toBeLessThan(1000)
  })
})
