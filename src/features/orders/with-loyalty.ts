import 'server-only'
import { and, eq, sql, sum } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { loyaltyCards, loyaltyLedger, loyaltyRewards, orderLines, orders } from '@/db/schema'
import { getProgram } from '@/features/loyalty/program'
import { pointsForOrder, validBirthday } from '@/features/loyalty/rules'
import { addMovement, birthdayGiftTx, enrollTx, redeemTx, setBirthdayTx } from '@/features/loyalty/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx, TxCtx } from '@/lib/service-ctx'
import type { OrderInput } from './schema'
import { cancelOrderTx, completeOrderTx, insertOrderTx, prepareOrder } from './service'
import { requireAnyPermission } from '@/features/members/permissions'

export type OrderLoyalty = {
  join?: boolean
  rewardId?: string
  birthdayGift?: boolean
  birthday?: { day: number; month: number }
  consentSource?: string
  consentText?: string
}

export type PlaceOrderInput = OrderInput & {
  status: 'pending' | 'completed'
  loyalty?: OrderLoyalty
  externalId?: string
  siteKeyId?: string
}

export type PlacedOrder = { id: string; created: boolean; pointsSpent: number; pointsExpected: number }

/** Thrown inside the savepoint to undo every write of a refused order (enrolment, redemption…). */
class Refused extends Error {
  constructor(readonly result: ActionResult<never>) {
    super('refused')
  }
}

async function spentOn(tx: Tx, orderId: string): Promise<number> {
  const [row] = await tx
    .select({ total: sum(loyaltyLedger.delta) })
    .from(loyaltyLedger)
    .where(and(eq(loyaltyLedger.orderId, orderId), eq(loyaltyLedger.kind, 'redeem')))
  return -Number(row?.total ?? 0)
}

async function hasWelcome(tx: Tx, accountId: string, contactId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: loyaltyLedger.id })
    .from(loyaltyLedger)
    .where(and(eq(loyaltyLedger.accountId, accountId), eq(loyaltyLedger.contactId, contactId), eq(loyaltyLedger.kind, 'welcome')))
    .limit(1)
  return !!row
}

/**
 * Creates an order with its loyalty side effects, all or nothing:
 * enrolment, birthday, reward redemption and birthday gift (as free lines), points to earn.
 * The same externalId twice returns the first order untouched (sites retry requests).
 */
export async function placeOrderTx(tx: Tx, ctx: TxCtx, input: PlaceOrderInput): Promise<ActionResult<PlacedOrder>> {
  if (input.externalId) {
    const [existing] = await tx
      .select({ id: orders.id, pointsExpected: orders.pointsExpected })
      .from(orders)
      .where(and(eq(orders.accountId, ctx.accountId), eq(orders.externalId, input.externalId)))
    if (existing) return ok({ id: existing.id, created: false, pointsSpent: await spentOn(tx, existing.id), pointsExpected: existing.pointsExpected })
  }
  const { status, loyalty = {}, externalId, siteKeyId, ...orderFields } = input
  const prepared = prepareOrder(orderFields)
  if (!prepared.ok) return prepared
  const o = prepared.data
  const wantsLoyalty = loyalty.join || loyalty.rewardId || loyalty.birthdayGift || loyalty.birthday
  if (wantsLoyalty && !o.contactId) return fail('Per i punti serve una persona collegata all’ordine', 'invalid')
  if (loyalty.birthday && !validBirthday(loyalty.birthday.day, loyalty.birthday.month)) return fail('La data del compleanno non esiste', 'invalid')

  try {
    return await tx.transaction(async sp => {
      const contactId = o.contactId
      if (contactId && loyalty.join) {
        const via = o.channel === 'sito' ? 'sito' : 'cassa'
        const r = await enrollTx(sp, ctx, contactId, via, { birthday: loyalty.birthday, consentSource: loyalty.consentSource, consentText: loyalty.consentText })
        if (r === 'not_found') throw new Refused(fail('Contatto non trovato', 'not_found'))
      }
      if (contactId && loyalty.birthday && !loyalty.join) {
        // Only fills a missing birthday: an existing one is never changed from an order (the result is ignored).
        await setBirthdayTx(sp, ctx, contactId, loyalty.birthday)
      }

      const inserted = await insertOrderTx(sp, ctx, o, 'pending', { externalId, siteKeyId })
      if (!inserted.ok) throw new Refused(inserted)
      const orderId = inserted.data.id
      let pointsSpent = 0
      let position = o.lines.length

      if (contactId && loyalty.rewardId) {
        const r = await redeemTx(sp, ctx, contactId, loyalty.rewardId, orderId)
        if (!r.ok) throw new Refused(r)
        const [reward] = await sp.select({ name: loyaltyRewards.name, cost: loyaltyRewards.cost }).from(loyaltyRewards).where(eq(loyaltyRewards.id, loyalty.rewardId))
        pointsSpent += reward.cost
        await sp.insert(orderLines).values({ orderId, accountId: ctx.accountId, name: `Omaggio: ${reward.name}`, quantity: 1, unitPriceCents: 0, isReward: true, position: position++ })
      }
      if (contactId && loyalty.birthdayGift) {
        const r = await birthdayGiftTx(sp, ctx, contactId, orderId)
        if (!r.ok) throw new Refused(r)
        await sp.insert(orderLines).values({ orderId, accountId: ctx.accountId, name: `Regalo di compleanno: ${r.data.rewardName}`, quantity: 1, unitPriceCents: 0, isReward: true, position: position++ })
      }

      let pointsExpected = 0
      let pointsWelcome = 0
      if (contactId) {
        const [card] = await sp.select({ contactId: loyaltyCards.contactId }).from(loyaltyCards).where(eq(loyaltyCards.contactId, contactId))
        if (card) {
          const program = await getProgram(sp, ctx.accountId)
          const first = !(await hasWelcome(sp, ctx.accountId, contactId))
          pointsExpected = pointsForOrder(program, o.paidCents, o.orderedAt, first)
          pointsWelcome = first ? program.welcomeBonus : 0
        }
      }
      await sp.update(orders).set({ pointsExpected, pointsWelcome }).where(eq(orders.id, orderId))
      if (status === 'completed') await completeOrderWithPointsTx(sp, ctx, orderId)
      return ok({ id: orderId, created: true, pointsSpent, pointsExpected })
    })
  } catch (e) {
    if (e instanceof Refused) return e.result
    throw e
  }
}

/** Completes the order and credits its points once (the order row is locked; a unique index is the backstop). */
export async function completeOrderWithPointsTx(tx: Tx, ctx: TxCtx, orderId: string) {
  const result = await completeOrderTx(tx, ctx, orderId)
  if (result !== 'completed') return result
  const [o] = await tx
    .select({ contactId: orders.contactId, pointsExpected: orders.pointsExpected, pointsWelcome: orders.pointsWelcome })
    .from(orders)
    .where(eq(orders.id, orderId))
  if (!o?.contactId || o.pointsExpected <= 0) return result
  const [card] = await tx.select({ contactId: loyaltyCards.contactId }).from(loyaltyCards).where(eq(loyaltyCards.contactId, o.contactId))
  if (!card) return result
  const earned = o.pointsExpected - o.pointsWelcome
  if (earned > 0) await addMovement(tx, ctx, o.contactId, { delta: earned, kind: 'earn', orderId }, 'Punti dall’ordine')
  if (o.pointsWelcome > 0 && !(await hasWelcome(tx, ctx.accountId, o.contactId))) {
    await addMovement(tx, ctx, o.contactId, { delta: o.pointsWelcome, kind: 'welcome', orderId }, 'Bonus di benvenuto')
  }
  return result
}

/** Cancels a pending order: points spent on it come back once, and a birthday gift used with it is available again. */
export async function cancelOrderWithPointsTx(tx: Tx, ctx: TxCtx, orderId: string) {
  const result = await cancelOrderTx(tx, ctx, orderId)
  if (result !== 'cancelled') return result
  const [o] = await tx.select({ contactId: orders.contactId }).from(orders).where(eq(orders.id, orderId))
  if (!o?.contactId) return result
  const spent = await spentOn(tx, orderId)
  if (spent > 0) await addMovement(tx, ctx, o.contactId, { delta: spent, kind: 'refund', orderId }, 'Punti restituiti: ordine annullato')
  const [gift] = await tx
    .select({ id: loyaltyLedger.id })
    .from(loyaltyLedger)
    .where(and(eq(loyaltyLedger.orderId, orderId), eq(loyaltyLedger.kind, 'birthday')))
  if (gift) await tx.update(loyaltyCards).set({ birthdayUsedYear: sql`null` }).where(eq(loyaltyCards.contactId, o.contactId))
  return result
}

// Service wrappers for the order pages and the cash desk.
export async function placeOrderFor(ctx: ServiceCtx, input: PlaceOrderInput): Promise<ActionResult<PlacedOrder>> {
  const denied = requireAnyPermission(ctx, ['orders', 'edit'], ['loyalty_desk', 'edit'])
  if (denied) return denied
  return withUserDb(ctx.userId, tx => placeOrderTx(tx, ctx, input))
}

export async function completeOrderFor(ctx: ServiceCtx, orderId: string): Promise<ActionResult<null>> {
  const denied = requireAnyPermission(ctx, ['orders', 'edit'], ['loyalty_desk', 'edit'])
  if (denied) return denied
  const r = await withUserDb(ctx.userId, tx => completeOrderWithPointsTx(tx, ctx, orderId))
  if (r === 'not_found') return fail('Ordine non trovato', 'not_found')
  if (r === 'cancelled') return fail('L’ordine è stato annullato', 'conflict')
  return ok(null)
}

export async function cancelOrderFor(ctx: ServiceCtx, orderId: string): Promise<ActionResult<null>> {
  const denied = requireAnyPermission(ctx, ['orders', 'edit'], ['loyalty_desk', 'edit'])
  if (denied) return denied
  const r = await withUserDb(ctx.userId, tx => cancelOrderWithPointsTx(tx, ctx, orderId))
  if (r === 'not_found') return fail('Ordine non trovato', 'not_found')
  if (r === 'refused') return fail('Un ordine completato non si può annullare', 'conflict')
  return ok(null)
}
