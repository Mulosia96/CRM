import 'server-only'
import { and, asc, count, desc, eq, gte, sql, sum } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { contacts, loyaltyCards, loyaltyLedger, loyaltyRewards, orders, type EnrolledVia, type LedgerKind } from '@/db/schema'
import { DEFAULT_NOTICE, recordConsent } from '@/features/gdpr/consents'
import { requirePermission, can } from '@/features/members/permissions'
import { recordTimeline } from '@/features/timeline/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx, TxCtx } from '@/lib/service-ctx'
import { getProgram } from './program'
import { birthdayStatus, levelFor, romeParts, validBirthday, type BirthdayState, type LevelKey } from './rules'

export type RewardRow = { id: string; name: string; cost: number; active: boolean; position: number }

export async function listRewards(tx: Tx, accountId: string, opts: { activeOnly?: boolean } = {}): Promise<RewardRow[]> {
  return tx
    .select({ id: loyaltyRewards.id, name: loyaltyRewards.name, cost: loyaltyRewards.cost, active: loyaltyRewards.active, position: loyaltyRewards.position })
    .from(loyaltyRewards)
    .where(and(eq(loyaltyRewards.accountId, accountId), opts.activeOnly ? eq(loyaltyRewards.active, true) : undefined))
    .orderBy(asc(loyaltyRewards.position), asc(loyaltyRewards.cost))
}

function rewardInput(input: { name: string; cost: number }): { name: string; cost: number } | string {
  const name = input.name.trim().slice(0, 120)
  if (!name) return 'Scrivi il nome del premio'
  if (!Number.isInteger(input.cost) || input.cost < 1 || input.cost > 100_000) return 'Il costo è un numero intero di punti, almeno 1'
  return { name, cost: input.cost }
}

export async function createRewardFor(ctx: ServiceCtx, input: { name: string; cost: number }): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'loyalty_rules', 'edit')
  if (denied) return denied
  const r = rewardInput(input)
  if (typeof r === 'string') return fail(r, 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${loyaltyRewards.position}), -1) + 1` })
      .from(loyaltyRewards)
      .where(eq(loyaltyRewards.accountId, ctx.accountId))
    const [row] = await tx.insert(loyaltyRewards).values({ accountId: ctx.accountId, ...r, position: next }).returning({ id: loyaltyRewards.id })
    return ok({ id: row.id })
  })
}

export async function updateRewardFor(ctx: ServiceCtx, id: string, input: { name: string; cost: number; active: boolean }): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'loyalty_rules', 'edit')
  if (denied) return denied
  const r = rewardInput(input)
  if (typeof r === 'string') return fail(r, 'invalid')
  const updated = await withUserDb(ctx.userId, tx =>
    tx
      .update(loyaltyRewards)
      .set({ ...r, active: input.active })
      .where(and(eq(loyaltyRewards.accountId, ctx.accountId), eq(loyaltyRewards.id, id)))
      .returning({ id: loyaltyRewards.id }),
  )
  return updated.length > 0 ? ok(null) : fail('Premio non trovato', 'not_found')
}

export async function reorderRewardsFor(ctx: ServiceCtx, ids: string[]): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'loyalty_rules', 'edit')
  if (denied) return denied
  await withUserDb(ctx.userId, async tx => {
    for (const [i, id] of ids.entries()) {
      await tx
        .update(loyaltyRewards)
        .set({ position: i })
        .where(and(eq(loyaltyRewards.accountId, ctx.accountId), eq(loyaltyRewards.id, id)))
    }
  })
  return ok(null)
}

export type CardStatus = {
  enrolled: boolean
  enrolledAt: string | null
  points: number
  pendingPoints: number
  level: LevelKey
  orders12m: number
  spentCents12m: number
  birthday: { day: number; month: number } | null
  birthdayState: BirthdayState
  rewards: { id: string; name: string; cost: number; affordable: boolean }[]
}

export async function pointsBalance(tx: Tx, accountId: string, contactId: string): Promise<number> {
  const [row] = await tx
    .select({ total: sum(loyaltyLedger.delta) })
    .from(loyaltyLedger)
    .where(and(eq(loyaltyLedger.accountId, accountId), eq(loyaltyLedger.contactId, contactId)))
  return Number(row?.total ?? 0)
}

const twelveMonthsAgo = sql`now() - interval '12 months'`

export async function cardStatus(tx: Tx, accountId: string, contactId: string, now = new Date()): Promise<CardStatus> {
  const program = await getProgram(tx, accountId)
  const [card] = await tx
    .select()
    .from(loyaltyCards)
    .where(and(eq(loyaltyCards.accountId, accountId), eq(loyaltyCards.contactId, contactId)))
  const points = await pointsBalance(tx, accountId, contactId)
  const [pending] = await tx
    .select({ total: sum(orders.pointsExpected) })
    .from(orders)
    .where(and(eq(orders.accountId, accountId), eq(orders.contactId, contactId), eq(orders.status, 'pending')))
  const [stats] = await tx
    .select({ n: count(), spent: sum(orders.paidCents) })
    .from(orders)
    .where(and(eq(orders.accountId, accountId), eq(orders.contactId, contactId), eq(orders.status, 'completed'), gte(orders.orderedAt, twelveMonthsAgo)))
  const orders12m = stats?.n ?? 0
  const spentCents12m = Number(stats?.spent ?? 0)
  const rewards = await listRewards(tx, accountId, { activeOnly: true })
  return {
    enrolled: !!card,
    enrolledAt: card?.enrolledAt.toISOString() ?? null,
    points,
    pendingPoints: card ? Number(pending?.total ?? 0) : 0,
    level: levelFor(program, orders12m, spentCents12m),
    orders12m,
    spentCents12m,
    birthday: card?.birthdayDay && card.birthdayMonth ? { day: card.birthdayDay, month: card.birthdayMonth } : null,
    birthdayState: card ? birthdayStatus(card, program.birthday.minDaysSinceSet, now) : { state: 'none' },
    rewards: rewards.map(r => ({ id: r.id, name: r.name, cost: r.cost, affordable: !!card && r.cost <= points })),
  }
}

/** The card of a person, locked until the end of the transaction (serializes redemptions). */
async function lockCard(tx: Tx, accountId: string, contactId: string) {
  const [card] = await tx
    .select()
    .from(loyaltyCards)
    .where(and(eq(loyaltyCards.accountId, accountId), eq(loyaltyCards.contactId, contactId)))
    .for('update')
  return card ?? null
}

async function addMovement(
  tx: Tx,
  ctx: TxCtx,
  contactId: string,
  m: { delta: number; kind: LedgerKind; orderId?: string | null; rewardId?: string | null; note?: string | null },
  label: string,
): Promise<string> {
  const [row] = await tx
    .insert(loyaltyLedger)
    .values({ accountId: ctx.accountId, contactId, delta: m.delta, kind: m.kind, orderId: m.orderId ?? null, rewardId: m.rewardId ?? null, note: m.note ?? null, createdBy: ctx.userId })
    .returning({ id: loyaltyLedger.id })
  await recordTimeline(tx, {
    accountId: ctx.accountId,
    entityType: 'contact',
    entityId: contactId,
    kind: 'points',
    actorUserId: ctx.userId,
    data: { delta: m.delta, kind: m.kind, label, ...(ctx.userId ? {} : { source: 'sito' }) },
  })
  return row.id
}

export { addMovement }

export async function enrollTx(
  tx: Tx,
  ctx: TxCtx,
  contactId: string,
  via: EnrolledVia,
  opts: { birthday?: { day: number; month: number }; consentSource?: string; consentText?: string } = {},
): Promise<'enrolled' | 'already' | 'not_found'> {
  const [c] = await tx.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.accountId, ctx.accountId), eq(contacts.id, contactId)))
  if (!c) return 'not_found'
  const inserted = await tx
    .insert(loyaltyCards)
    .values({ contactId, accountId: ctx.accountId, enrolledVia: via })
    .onConflictDoNothing()
    .returning({ contactId: loyaltyCards.contactId })
  if (inserted.length === 0) return 'already'
  if (opts.consentSource) {
    await recordConsent(tx, ctx, contactId, 'loyalty_profiling', 'granted', opts.consentSource, opts.consentText ?? DEFAULT_NOTICE.loyalty_profiling)
  }
  if (opts.birthday && validBirthday(opts.birthday.day, opts.birthday.month)) {
    await tx
      .update(loyaltyCards)
      .set({ birthdayDay: opts.birthday.day, birthdayMonth: opts.birthday.month, birthdaySetAt: new Date() })
      .where(eq(loyaltyCards.contactId, contactId))
  }
  await recordTimeline(tx, { accountId: ctx.accountId, entityType: 'contact', entityId: contactId, kind: 'loyalty_joined', actorUserId: ctx.userId, data: { via } })
  return 'enrolled'
}

/** Birthday (day and month) can be set once, as in Scrok; the owner corrects it with force. */
export async function setBirthdayTx(
  tx: Tx,
  ctx: TxCtx,
  contactId: string,
  b: { day: number; month: number },
  force = false,
): Promise<ActionResult<null>> {
  if (!validBirthday(b.day, b.month)) return fail('Questa data non esiste', 'invalid')
  const card = await lockCard(tx, ctx.accountId, contactId)
  if (!card) return fail('La persona non è iscritta alla raccolta punti', 'invalid')
  if (card.birthdayMonth && !force) return fail('Il compleanno è già registrato: solo il titolare può correggerlo', 'conflict')
  await tx
    .update(loyaltyCards)
    .set({ birthdayDay: b.day, birthdayMonth: b.month, birthdaySetAt: card.birthdaySetAt && force ? card.birthdaySetAt : new Date() })
    .where(eq(loyaltyCards.contactId, contactId))
  return ok(null)
}

export async function redeemTx(tx: Tx, ctx: TxCtx, contactId: string, rewardId: string, orderId?: string): Promise<ActionResult<{ ledgerId: string; points: number }>> {
  const card = await lockCard(tx, ctx.accountId, contactId)
  if (!card) return fail('La persona non è iscritta alla raccolta punti', 'invalid')
  const [reward] = await tx
    .select()
    .from(loyaltyRewards)
    .where(and(eq(loyaltyRewards.accountId, ctx.accountId), eq(loyaltyRewards.id, rewardId), eq(loyaltyRewards.active, true)))
  if (!reward) return fail('Premio non trovato', 'not_found')
  const balance = await pointsBalance(tx, ctx.accountId, contactId)
  if (reward.cost > balance) return fail(`Servono ${reward.cost} punti: ne ha ${balance}`, 'conflict')
  const ledgerId = await addMovement(tx, ctx, contactId, { delta: -reward.cost, kind: 'redeem', rewardId, orderId }, `Premio: ${reward.name}`)
  return ok({ ledgerId, points: balance - reward.cost })
}

export async function birthdayGiftTx(tx: Tx, ctx: TxCtx, contactId: string, orderId?: string): Promise<ActionResult<{ rewardName: string }>> {
  const program = await getProgram(tx, ctx.accountId)
  if (!program.birthday.rewardId) return fail('Nessun regalo di compleanno impostato nelle regole della fedeltà', 'invalid')
  const card = await lockCard(tx, ctx.accountId, contactId)
  if (!card) return fail('La persona non è iscritta alla raccolta punti', 'invalid')
  const now = new Date()
  const state = birthdayStatus(card, program.birthday.minDaysSinceSet, now)
  if (state.state !== 'available') return fail('Il regalo di compleanno non è disponibile adesso', 'conflict')
  const [reward] = await tx
    .select()
    .from(loyaltyRewards)
    .where(and(eq(loyaltyRewards.accountId, ctx.accountId), eq(loyaltyRewards.id, program.birthday.rewardId)))
  if (!reward) return fail('Il premio di compleanno non esiste più', 'not_found')
  await addMovement(tx, ctx, contactId, { delta: 0, kind: 'birthday', rewardId: reward.id, orderId }, `Regalo di compleanno: ${reward.name}`)
  await tx.update(loyaltyCards).set({ birthdayUsedYear: romeParts(now).year }).where(eq(loyaltyCards.contactId, contactId))
  return ok({ rewardName: reward.name })
}

/** Manual correction by the owner, with a reason; never below zero. */
export async function adjustPointsFor(ctx: ServiceCtx, contactId: string, delta: number, note: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'loyalty_rules', 'edit')
  if (denied) return denied
  const reason = note.trim().slice(0, 300)
  if (!reason) return fail('Scrivi il motivo della correzione', 'invalid')
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100_000) return fail('Indica un numero intero di punti diverso da zero', 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const card = await lockCard(tx, ctx.accountId, contactId)
    if (!card) return fail('La persona non è iscritta alla raccolta punti', 'invalid')
    const balance = await pointsBalance(tx, ctx.accountId, contactId)
    if (balance + delta < 0) return fail(`Il saldo non può andare sotto zero: ora ha ${balance} punti`, 'conflict')
    await addMovement(tx, ctx, contactId, { delta, kind: 'adjust', note: reason }, `Correzione: ${reason}`)
    return ok(null)
  })
}

export type LedgerRow = { id: string; delta: number; kind: LedgerKind; note: string | null; createdAt: Date; rewardName: string | null; orderId: string | null }

export async function ledgerOf(tx: Tx, accountId: string, contactId: string, limit = 10): Promise<LedgerRow[]> {
  return tx
    .select({
      id: loyaltyLedger.id,
      delta: loyaltyLedger.delta,
      kind: loyaltyLedger.kind,
      note: loyaltyLedger.note,
      createdAt: loyaltyLedger.createdAt,
      rewardName: loyaltyRewards.name,
      orderId: loyaltyLedger.orderId,
    })
    .from(loyaltyLedger)
    .leftJoin(loyaltyRewards, eq(loyaltyRewards.id, loyaltyLedger.rewardId))
    .where(and(eq(loyaltyLedger.accountId, accountId), eq(loyaltyLedger.contactId, contactId)))
    .orderBy(desc(loyaltyLedger.createdAt))
    .limit(limit)
}

// Service wrappers for the person page and the cash desk.
export async function enrollFor(ctx: ServiceCtx, contactId: string, consentSource: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'loyalty_desk', 'edit')
  if (denied) return denied
  if (!consentSource.trim()) return fail('Serve il consenso alla raccolta punti', 'invalid')
  const r = await withUserDb(ctx.userId, tx => enrollTx(tx, ctx, contactId, 'manuale', { consentSource: consentSource.trim() }))
  return r === 'not_found' ? fail('Contatto non trovato', 'not_found') : ok(null)
}

export async function redeemFor(ctx: ServiceCtx, contactId: string, rewardId: string): Promise<ActionResult<{ ledgerId: string; points: number }>> {
  const denied = requirePermission(ctx, 'loyalty_desk', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, tx => redeemTx(tx, ctx, contactId, rewardId))
}

export async function birthdayGiftFor(ctx: ServiceCtx, contactId: string): Promise<ActionResult<{ rewardName: string }>> {
  const denied = requirePermission(ctx, 'loyalty_desk', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, tx => birthdayGiftTx(tx, ctx, contactId))
}

export async function setBirthdayFor(ctx: ServiceCtx, contactId: string, b: { day: number; month: number }): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'loyalty_desk', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, tx => setBirthdayTx(tx, ctx, contactId, b, can(ctx.role, 'loyalty_rules', 'edit')))
}
