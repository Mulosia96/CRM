import { sql } from 'drizzle-orm'
import { beforeAll, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { grantFor } from '@/features/members/permissions'
import { runReport } from '@/features/reports/run'
import type { ReportSpec } from '@/features/reports/spec'
import { DASHBOARD_TEMPLATES } from '@/features/reports/templates'
import { createTestAccount, createTestUser, resetDb } from './helpers'

// Speed of reports (plan tappa 6, Task 13): 25.000 people and 50.000 orders, each report under 2 seconds,
// read from the data of the moment (no pre-computed tables).

let accountId: string
let userId: string
const owner = grantFor('titolare')
const modules = { loyalty: true, orders: true, sales: true, campaigns: true, events: true }
const PROVINCES = ['Cagliari', 'Sassari', 'Milano', 'Roma', 'Torino', 'Napoli', 'Firenze', 'Bari', 'Palermo', 'Bologna', 'MI', 'RM', 'Venezia', 'Genova']

beforeAll(async () => {
  await resetDb()
  userId = (await createTestUser()).userId
  accountId = (await createTestAccount(userId)).accountId
  // The field "Da dove arriva" made by "Farsi trovare" (tappa 17), used by a ready-made report.
  await adminDb.execute(sql`insert into public.custom_field_defs (account_id, object_type, key, label, type, options, position) values (${accountId}, 'contact', 'provenienza', 'Da dove arriva', 'text', '{}'::text[], 0)`)
  await adminDb.execute(sql`
    insert into public.contacts (account_id, first_name, source, address, created_at)
    select ${accountId}, 'P' || g, (array['manual','import','form'])[1 + g % 3],
      jsonb_build_object('province', (string_to_array(${PROVINCES.join(',')}, ','))[1 + g % ${PROVINCES.length}], 'city', 'C' || (g % 300)),
      now() - (g % 700 || ' days')::interval
    from generate_series(1, 25000) g`)
  await adminDb.execute(sql`
    insert into public.orders (account_id, contact_id, channel, status, total_cents, paid_cents, ordered_at, completed_at)
    select ${accountId}, c.id, (array['banco','sito','telefono'])[1 + (random() * 2)::int], 'completed', t, t, d, d
    from public.contacts c, generate_series(1, 2) g,
      lateral (select (random() * 10000)::int as t, now() - (random() * 500 || ' days')::interval as d) x
    where c.account_id = ${accountId}`)
  await adminDb.execute(sql`
    insert into public.order_lines (order_id, account_id, name, quantity, unit_price_cents)
    select o.id, o.account_id, 'Prodotto ' || (abs(hashtext(o.id::text)) % 120), 1 + abs(hashtext(o.id::text)) % 3, 500
    from public.orders o where o.account_id = ${accountId}`)
  for (const t of ['contacts', 'orders', 'order_lines']) await adminDb.execute(sql.raw(`analyze public.${t}`))
}, 180_000)

async function timed(spec: ReportSpec, period?: ReportSpec['period']) {
  const started = performance.now()
  const r = await withUserDb(userId, tx => runReport(tx, accountId, spec, { role: owner, modules, period }))
  return { r, ms: performance.now() - started }
}

describe('25.000 people and 50.000 orders', () => {
  test('sales by month and by region under 2 seconds', { timeout: 30_000 }, async () => {
    const { r, ms } = await timed({
      source: 'orders',
      measure: { op: 'sum', field: 'total' },
      split: [{ field: 'ordered_at', grain: 'month' }, { field: 'person.region' }],
      period: { preset: '12m' },
      chart: { type: 'pivot' },
    })
    expect(r.rows.length).toBeGreaterThan(12)
    expect(ms).toBeLessThan(2000)
  })

  test('customers by spending band × region under 2 seconds', { timeout: 30_000 }, async () => {
    const { r, ms } = await timed({
      source: 'contacts',
      measure: { op: 'count' },
      split: [{ field: 'spent', bands: [50, 100, 150] }, { field: 'region' }],
      chart: { type: 'pivot' },
    })
    expect(r.rows.reduce((s, x) => s + x.value, 0)).toBe(25_000)
    expect(ms).toBeLessThan(2000)
  })

  test('best-selling products under 2 seconds', { timeout: 30_000 }, async () => {
    const { r, ms } = await timed({
      source: 'order_lines',
      measure: { op: 'sum', field: 'quantity' },
      split: [{ field: 'product' }],
      period: { preset: '12m' },
      chart: { type: 'bar', horizontal: true },
    })
    expect(r.rows.length).toBe(120)
    expect(ms).toBeLessThan(2000)
  })

  test.each(DASHBOARD_TEMPLATES.flatMap(t => t.tiles.map(tile => [`${t.name}: ${tile.name}`, tile.spec] as const)))(
    'ready-made %s under 2 seconds',
    { timeout: 30_000 },
    async (_, spec) => {
      const { ms } = await timed(spec)
      expect(ms).toBeLessThan(2000)
    },
  )
})
