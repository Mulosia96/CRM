import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { and, count, eq, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { contacts, loyaltyCards, loyaltyLedger, orders } from '@/db/schema'
import { saveProgramFor } from '@/features/loyalty/program'
import { DEFAULT_PROGRAM } from '@/features/loyalty/rules'
import { filterWhere } from '@/features/segments/service'
import type { FilterCondition } from '@/features/segments/types'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

async function person(firstName: string, opts: { enrolled?: boolean; points?: number } = {}): Promise<string> {
  const [c] = await adminDb.insert(contacts).values({ accountId: ctx.accountId, firstName }).returning({ id: contacts.id })
  if (opts.enrolled) await adminDb.insert(loyaltyCards).values({ accountId: ctx.accountId, contactId: c.id, enrolledVia: 'cassa' })
  if (opts.points) await adminDb.insert(loyaltyLedger).values({ accountId: ctx.accountId, contactId: c.id, delta: opts.points, kind: 'adjust', note: 'test' })
  return c.id
}

const DAY = 86_400_000

async function order(contactId: string, euros: number, o: { status?: 'pending' | 'completed' | 'cancelled'; daysAgo?: number } = {}) {
  const cents = Math.round(euros * 100)
  await adminDb
    .insert(orders)
    .values({
      accountId: ctx.accountId,
      contactId,
      channel: 'banco',
      status: o.status ?? 'completed',
      totalCents: cents,
      paidCents: cents,
      orderedAt: new Date(Date.now() - (o.daysAgo ?? 1) * DAY),
    })
}

async function matching(...conditions: FilterCondition[]): Promise<string[]> {
  return withUserDb(ctx.userId, async tx => {
    const where = await filterWhere(tx, ctx.accountId, 'contact', { match: 'all', conditions })
    const rows = await tx
      .select({ name: contacts.firstName })
      .from(contacts)
      .where(and(eq(contacts.accountId, ctx.accountId), where))
    return rows.map(r => r.name!).sort()
  })
}

describe('order filters', () => {
  test('filter orders.total_12m gt 100 finds who spent more than 100 € in completed orders', async () => {
    const anna = await person('Anna')
    await order(anna, 60)
    await order(anna, 50)
    const bruno = await person('Bruno')
    await order(bruno, 150, { status: 'pending' })
    await order(bruno, 20)
    const carla = await person('Carla')
    await order(carla, 99.99)
    await person('Dario')
    expect(await matching({ field: 'orders.total_12m', op: 'gt', value: 100 })).toEqual(['Anna'])
    expect(await matching({ field: 'orders.total_12m', op: 'lt', value: '100,00' })).toEqual(['Bruno', 'Carla', 'Dario'])
  })

  test('orders older than 12 months do not count', async () => {
    const anna = await person('Anna')
    await order(anna, 500, { daysAgo: 400 })
    expect(await matching({ field: 'orders.count_12m', op: 'gte', value: 1 })).toEqual([])
    expect(await matching({ field: 'orders.total_12m', op: 'gt', value: 0 })).toEqual([])
    // The last order date still sees it.
    expect(await matching({ field: 'orders.last_date', op: 'is_not_empty' })).toEqual(['Anna'])
  })

  test('orders.count_12m and orders.last_date', async () => {
    const anna = await person('Anna')
    await order(anna, 10, { daysAgo: 3 })
    await order(anna, 10, { daysAgo: 40 })
    await order(anna, 10, { daysAgo: 2, status: 'cancelled' })
    const bruno = await person('Bruno')
    await order(bruno, 10, { daysAgo: 100 })
    expect(await matching({ field: 'orders.count_12m', op: 'eq', value: 2 })).toEqual(['Anna'])
    const tenDaysAgo = new Date(Date.now() - 10 * DAY).toLocaleDateString('it-IT', {
      timeZone: 'Europe/Rome',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
    expect(await matching({ field: 'orders.last_date', op: 'gte', value: tenDaysAgo })).toEqual(['Anna'])
  })
})

describe('loyalty filters', () => {
  test('loyalty.enrolled and loyalty.points', async () => {
    await person('Anna', { enrolled: true, points: 40 })
    await person('Bruno', { enrolled: true, points: 5 })
    await person('Carla')
    expect(await matching({ field: 'loyalty.enrolled', op: 'eq', value: true })).toEqual(['Anna', 'Bruno'])
    expect(await matching({ field: 'loyalty.enrolled', op: 'eq', value: false })).toEqual(['Carla'])
    expect(await matching({ field: 'loyalty.points', op: 'gte', value: 10 })).toEqual(['Anna'])
  })

  test('filter loyalty.level eq vip uses the program thresholds', async () => {
    const r = await saveProgramFor(ctx, {
      ...DEFAULT_PROGRAM,
      levels: {
        occasionale: { minOrders: 1, minSpentCents: 1000 },
        abituale: { minOrders: 2, minSpentCents: 2000 },
        fedele: { minOrders: 3, minSpentCents: 3000 },
        vip: { minOrders: 4, minSpentCents: 1_000_000 },
      },
    })
    expect(r.ok).toBe(true)
    const anna = await person('Anna', { enrolled: true })
    for (let i = 0; i < 4; i++) await order(anna, 1)
    const bruno = await person('Bruno', { enrolled: true })
    for (let i = 0; i < 3; i++) await order(bruno, 1)
    const carla = await person('Carla') // not enrolled: no level
    for (let i = 0; i < 5; i++) await order(carla, 1)
    const dario = await person('Dario', { enrolled: true }) // big spender, few orders
    await order(dario, 10_000)
    await person('Elena', { enrolled: true })
    expect(await matching({ field: 'loyalty.level', op: 'eq', value: 'vip' })).toEqual(['Anna', 'Dario'])
    expect(await matching({ field: 'loyalty.level', op: 'eq', value: 'fedele' })).toEqual(['Bruno'])
    expect(await matching({ field: 'loyalty.level', op: 'eq', value: 'nuovo' })).toEqual(['Elena'])
    expect(await matching({ field: 'loyalty.level', op: 'is_empty' })).toEqual(['Carla'])
  })

  test('a level that does not exist is refused', async () => {
    await expect(matching({ field: 'loyalty.level', op: 'eq', value: 'platino' })).rejects.toThrow()
  })
})

describe('speed', () => {
  test('25.000 contacts with 50.000 orders: total_12m filter under 1 second', { timeout: 60_000 }, async () => {
    await adminDb.execute(sql`
      insert into public.contacts (account_id, first_name)
      select ${ctx.accountId}, 'P' || g from generate_series(1, 25000) g`)
    await adminDb.execute(sql`
      insert into public.orders (account_id, contact_id, channel, status, total_cents, paid_cents, ordered_at)
      select ${ctx.accountId}, c.id, 'banco', 'completed', (random() * 10000)::int, 0, now() - (random() * 500 || ' days')::interval
      from public.contacts c, generate_series(1, 2) g where c.account_id = ${ctx.accountId}`)
    await adminDb.execute(sql`update public.orders set paid_cents = total_cents where account_id = ${ctx.accountId}`)
    await adminDb.execute(sql`analyze public.orders`)
    await adminDb.execute(sql`analyze public.contacts`)
    const started = performance.now()
    const n = await withUserDb(ctx.userId, async tx => {
      const where = await filterWhere(tx, ctx.accountId, 'contact', { match: 'all', conditions: [{ field: 'orders.total_12m', op: 'gt', value: 100 }] })
      const [row] = await tx
        .select({ n: count() })
        .from(contacts)
        .where(and(eq(contacts.accountId, ctx.accountId), where))
      return row.n
    })
    const ms = performance.now() - started
    expect(n).toBeGreaterThan(0)
    expect(ms).toBeLessThan(1000)
  })
})
