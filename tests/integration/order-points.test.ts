import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb, type Tx } from '@/db/client'
import { loyaltyLedger, orders } from '@/db/schema'
import { createContactFor } from '@/features/contacts/service'
import { saveProgramFor } from '@/features/loyalty/program'
import { DEFAULT_PROGRAM } from '@/features/loyalty/rules'
import { adjustPointsFor, cardStatus, createRewardFor, enrollTx, setBirthdayTx } from '@/features/loyalty/service'
import { cancelOrderWithPointsTx, completeOrderWithPointsTx, placeOrderTx } from '@/features/orders/with-loyalty'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx
let anna: string

const tx = <T>(fn: (t: Tx) => Promise<T>) => withUserDb(ctx.userId, fn)
const status = () => tx(t => cardStatus(t, ctx.accountId, anna))
const TUESDAY = new Date('2026-10-13T10:00:00Z')

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
  const c = await createContactFor(ctx, { firstName: 'Anna', phone: '3451234567' })
  if (!c.ok) throw new Error('setup')
  anna = c.data.id
  await tx(t => enrollTx(t, ctx, anna, 'cassa'))
})

async function pending(totalCents: number, extra: Parameters<typeof placeOrderTx>[2] extends infer I ? Partial<I> : never = {}) {
  const r = await tx(t => placeOrderTx(t, ctx, { contactId: anna, channel: 'sito', totalCents, orderedAt: TUESDAY, status: 'pending', ...extra }))
  if (!r.ok) throw new Error(r.error)
  return r.data
}

const ledger = (orderId: string) => adminDb.select().from(loyaltyLedger).where(eq(loyaltyLedger.orderId, orderId))

describe('earning', () => {
  test('completing an order earns points once', async () => {
    const o = await pending(2000)
    expect(o.pointsExpected).toBe(20)
    await tx(t => completeOrderWithPointsTx(t, ctx, o.id))
    await tx(t => completeOrderWithPointsTx(t, ctx, o.id))
    expect((await ledger(o.id)).filter(l => l.kind === 'earn').map(l => l.delta)).toEqual([20])
    expect((await status()).points).toBe(20)
  })

  test('first order adds the welcome bonus once', async () => {
    await saveProgramFor(ctx, { ...DEFAULT_PROGRAM, welcomeBonus: 10 })
    const first = await pending(1000)
    await tx(t => completeOrderWithPointsTx(t, ctx, first.id))
    const second = await pending(1000)
    expect(second.pointsExpected).toBe(10)
    await tx(t => completeOrderWithPointsTx(t, ctx, second.id))
    const kinds = await adminDb.select({ kind: loyaltyLedger.kind, delta: loyaltyLedger.delta }).from(loyaltyLedger).where(eq(loyaltyLedger.contactId, anna))
    expect(kinds.filter(k => k.kind === 'welcome')).toEqual([{ kind: 'welcome', delta: 10 }])
    expect((await status()).points).toBe(30)
  })

  test('a person without a card earns no points', async () => {
    const other = await createContactFor(ctx, { firstName: 'Senza tessera' })
    if (!other.ok) throw new Error('setup')
    const r = await tx(t => placeOrderTx(t, ctx, { contactId: other.data.id, channel: 'banco', totalCents: 5000, status: 'completed' }))
    expect(r).toMatchObject({ ok: true, data: { pointsExpected: 0 } })
    expect(await adminDb.select().from(loyaltyLedger).where(eq(loyaltyLedger.contactId, other.data.id))).toEqual([])
  })

  test('points use the Rome weekday of ordered_at', async () => {
    await saveProgramFor(ctx, { ...DEFAULT_PROGRAM, multipliers: [{ weekday: 3, factor: 2 }] })
    const o = await pending(1000, { orderedAt: new Date('2026-10-13T23:30:00Z') })
    expect(o.pointsExpected).toBe(20)
  })

  test('a completed order placed at the counter earns at once', async () => {
    const r = await tx(t => placeOrderTx(t, ctx, { contactId: anna, channel: 'banco', totalCents: 1500, status: 'completed' }))
    expect(r).toMatchObject({ ok: true })
    expect((await status()).points).toBe(15)
  })
})

describe('idempotency and cancellation', () => {
  test('the same externalId twice returns the same order', async () => {
    const a = await pending(1000, { externalId: 'scrok-1' })
    const b = await pending(9999, { externalId: 'scrok-1' })
    expect(a.created).toBe(true)
    expect(b).toMatchObject({ id: a.id, created: false })
    expect(
      await adminDb
        .select()
        .from(orders)
        .where(and(eq(orders.accountId, ctx.accountId), eq(orders.externalId, 'scrok-1'))),
    ).toHaveLength(1)
  })

  test('cancel after a redemption refunds once and earns nothing', async () => {
    await adjustPointsFor(ctx, anna, 20, 'saldo di prova')
    const reward = await createRewardFor(ctx, { name: 'Bibita', cost: 15 })
    if (!reward.ok) throw new Error('reward')
    const o = await pending(1000, { loyalty: { rewardId: reward.data.id } })
    expect(o.pointsSpent).toBe(15)
    expect((await status()).points).toBe(5)
    await tx(t => cancelOrderWithPointsTx(t, ctx, o.id))
    await tx(t => cancelOrderWithPointsTx(t, ctx, o.id))
    expect((await status()).points).toBe(20)
    const rows = await ledger(o.id)
    expect(rows.filter(r => r.kind === 'refund').map(r => r.delta)).toEqual([15])
    expect(rows.filter(r => r.kind === 'earn')).toEqual([])
    await tx(t => completeOrderWithPointsTx(t, ctx, o.id))
    expect((await ledger(o.id)).filter(r => r.kind === 'earn')).toEqual([])
  })

  test('the reward is a free line of the order', async () => {
    await adjustPointsFor(ctx, anna, 20, 'saldo di prova')
    const reward = await createRewardFor(ctx, { name: 'Bibita', cost: 15 })
    if (!reward.ok) throw new Error('reward')
    const r = await tx(t =>
      placeOrderTx(t, ctx, {
        contactId: anna,
        channel: 'sito',
        status: 'pending',
        lines: [{ name: 'Margherita', quantity: 1, unitPriceCents: 650 }],
        loyalty: { rewardId: reward.data.id },
      }),
    )
    if (!r.ok) throw new Error(r.error)
    const [o] = await adminDb.select().from(orders).where(eq(orders.id, r.data.id))
    expect(o).toMatchObject({ totalCents: 650, paidCents: 650, pointsExpected: 6 })
  })

  test('cancel gives the birthday gift back', async () => {
    const reward = await createRewardFor(ctx, { name: 'Margherita', cost: 60 })
    if (!reward.ok) throw new Error('reward')
    await saveProgramFor(ctx, { ...DEFAULT_PROGRAM, birthday: { rewardId: reward.data.id, minDaysSinceSet: 0 } })
    const month = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', month: 'numeric' }).format(new Date()))
    await tx(t => setBirthdayTx(t, ctx, anna, { day: 1, month }))
    const o = await pending(1000, { loyalty: { birthdayGift: true } })
    expect((await status()).birthdayState.state).toBe('used')
    await tx(t => cancelOrderWithPointsTx(t, ctx, o.id))
    expect((await status()).birthdayState.state).toBe('available')
  })

  test('a reward that cannot be paid stops the whole order', async () => {
    const reward = await createRewardFor(ctx, { name: 'Pizza', cost: 60 })
    if (!reward.ok) throw new Error('reward')
    const r = await tx(t =>
      placeOrderTx(t, ctx, { contactId: anna, channel: 'sito', totalCents: 1000, status: 'pending', loyalty: { rewardId: reward.data.id } }),
    )
    expect(r).toMatchObject({ ok: false, code: 'conflict' })
    expect(await adminDb.select().from(orders).where(eq(orders.accountId, ctx.accountId))).toEqual([])
  })
})
