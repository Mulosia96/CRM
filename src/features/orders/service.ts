import 'server-only'
import { and, asc, count, desc, eq, gte, inArray, lt, sql, sum, type SQL } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { catalogItems, companies, contacts, orderLines, orders, type OrderChannel, type OrderStatus } from '@/db/schema'
import { recordTimeline } from '@/features/timeline/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { formatEuro } from '@/lib/money'
import type { ServiceCtx, TxCtx } from '@/lib/service-ctx'
import { orderInput, type OrderInput } from './schema'
import { requireAnyPermission } from '@/features/members/permissions'

export type OrderRow = {
  id: string
  contactId: string | null
  companyId: string | null
  externalId: string | null
  channel: OrderChannel
  status: OrderStatus
  totalCents: number
  paidCents: number
  pointsExpected: number
  orderedAt: Date
  completedAt: Date | null
  cancelledAt: Date | null
  notes: string | null
  /** Name of the person (or company) the order belongs to, for lists. */
  customer: string | null
}

export type OrderLineRow = { id: string; productId: string | null; name: string; quantity: number; unitPriceCents: number; isReward: boolean }

const columns = {
  id: orders.id,
  contactId: orders.contactId,
  companyId: orders.companyId,
  externalId: orders.externalId,
  channel: orders.channel,
  status: orders.status,
  totalCents: orders.totalCents,
  paidCents: orders.paidCents,
  pointsExpected: orders.pointsExpected,
  orderedAt: orders.orderedAt,
  completedAt: orders.completedAt,
  cancelledAt: orders.cancelledAt,
  notes: orders.notes,
  customer: sql<string | null>`coalesce(nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), ''), ${contacts.email}, ${contacts.phone}, ${companies.name})`,
}

/** Validated order, ready to insert: totals computed from the lines when there are lines. */
export type PreparedOrder = {
  contactId: string | null
  companyId: string | null
  channel: OrderChannel
  orderedAt: Date
  totalCents: number
  paidCents: number
  notes: string | null
  lines: { productId: string | null; name: string; quantity: number; unitPriceCents: number; isReward: boolean }[]
}

export function prepareOrder(input: OrderInput): ActionResult<PreparedOrder> {
  const parsed = orderInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Ordine non valido', 'invalid')
  const o = parsed.data
  const lines = (o.lines ?? []).map(l => ({ ...l, productId: l.productId ?? null, isReward: l.isReward ?? false }))
  const fromLines = lines.length > 0
  const totalCents = fromLines ? lines.reduce((s, l) => s + l.quantity * l.unitPriceCents, 0) : o.totalCents!
  const paidCents = fromLines ? lines.filter(l => !l.isReward).reduce((s, l) => s + l.quantity * l.unitPriceCents, 0) : o.totalCents!
  return ok({
    contactId: o.contactId ?? null,
    companyId: o.companyId ?? null,
    channel: o.channel,
    orderedAt: o.orderedAt ?? new Date(),
    totalCents,
    paidCents,
    notes: o.notes ?? null,
    lines,
  })
}

/** Inserts a prepared order with its lines; checks that the person or company belongs to the account. */
export async function insertOrderTx(
  tx: Tx,
  ctx: TxCtx,
  o: PreparedOrder,
  status: OrderStatus,
  extra: { externalId?: string | null; siteKeyId?: string | null; pointsExpected?: number } = {},
): Promise<ActionResult<{ id: string }>> {
  if (o.contactId) {
    const [c] = await tx.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.accountId, ctx.accountId), eq(contacts.id, o.contactId)))
    if (!c) return fail('Contatto non trovato', 'not_found')
  }
  if (o.companyId) {
    const [c] = await tx.select({ id: companies.id }).from(companies).where(and(eq(companies.accountId, ctx.accountId), eq(companies.id, o.companyId)))
    if (!c) return fail('Azienda non trovata', 'not_found')
  }
  const productIds = [...new Set(o.lines.map(l => l.productId).filter((id): id is string => id !== null))]
  if (productIds.length > 0) {
    const found = await tx
      .select({ id: catalogItems.id })
      .from(catalogItems)
      .where(and(eq(catalogItems.accountId, ctx.accountId), inArray(catalogItems.id, productIds)))
    if (found.length !== productIds.length) return fail('Prodotto non trovato', 'not_found')
  }
  const [row] = await tx
    .insert(orders)
    .values({
      accountId: ctx.accountId,
      contactId: o.contactId,
      companyId: o.companyId,
      externalId: extra.externalId ?? null,
      siteKeyId: extra.siteKeyId ?? null,
      channel: o.channel,
      status,
      totalCents: o.totalCents,
      paidCents: o.paidCents,
      pointsExpected: extra.pointsExpected ?? 0,
      orderedAt: o.orderedAt,
      completedAt: status === 'completed' ? new Date() : null,
      notes: o.notes,
      createdBy: ctx.userId,
    })
    .returning({ id: orders.id })
  if (o.lines.length > 0) {
    await tx.insert(orderLines).values(o.lines.map((l, i) => ({ ...l, orderId: row.id, accountId: ctx.accountId, position: i })))
  }
  const owner = o.contactId ? { entityType: 'contact' as const, entityId: o.contactId } : o.companyId ? { entityType: 'company' as const, entityId: o.companyId } : null
  if (owner) {
    await recordTimeline(tx, {
      accountId: ctx.accountId,
      ...owner,
      kind: 'order',
      actorUserId: ctx.userId,
      data: { orderId: row.id, total: formatEuro(o.totalCents), channel: o.channel, status, source: ctx.userId ? undefined : 'sito' },
    })
  }
  return ok({ id: row.id })
}

export async function createOrderFor(ctx: ServiceCtx, input: OrderInput, status: 'pending' | 'completed' = 'completed'): Promise<ActionResult<{ id: string }>> {
  const denied = requireAnyPermission(ctx, ['orders', 'edit'], ['loyalty_desk', 'edit'])
  if (denied) return denied
  const prepared = prepareOrder(input)
  if (!prepared.ok) return prepared
  return withUserDb(ctx.userId, tx => insertOrderTx(tx, ctx, prepared.data, status))
}

/** pending → completed. Idempotent: a second call says 'already'. */
export async function completeOrderTx(tx: Tx, ctx: TxCtx, orderId: string): Promise<'completed' | 'already' | 'cancelled' | 'not_found'> {
  const [o] = await tx
    .select({ status: orders.status })
    .from(orders)
    .where(and(eq(orders.accountId, ctx.accountId), eq(orders.id, orderId)))
    .for('update')
  if (!o) return 'not_found'
  if (o.status === 'completed') return 'already'
  if (o.status === 'cancelled') return 'cancelled'
  await tx.update(orders).set({ status: 'completed', completedAt: new Date() }).where(eq(orders.id, orderId))
  return 'completed'
}

/** pending → cancelled. A completed order cannot be cancelled ('refused'). */
export async function cancelOrderTx(tx: Tx, ctx: TxCtx, orderId: string): Promise<'cancelled' | 'already' | 'refused' | 'not_found'> {
  const [o] = await tx
    .select({ status: orders.status })
    .from(orders)
    .where(and(eq(orders.accountId, ctx.accountId), eq(orders.id, orderId)))
    .for('update')
  if (!o) return 'not_found'
  if (o.status === 'cancelled') return 'already'
  if (o.status === 'completed') return 'refused'
  await tx.update(orders).set({ status: 'cancelled', cancelledAt: new Date() }).where(eq(orders.id, orderId))
  return 'cancelled'
}

export type OrderListOptions = {
  contactId?: string
  companyId?: string
  status?: OrderStatus
  channel?: OrderChannel
  from?: Date
  to?: Date
  page: number
  pageSize: number
}

export async function listOrders(tx: Tx, accountId: string, opts: OrderListOptions): Promise<{ rows: OrderRow[]; total: number; sumCents: number }> {
  const conditions: SQL[] = [eq(orders.accountId, accountId)]
  if (opts.contactId) conditions.push(eq(orders.contactId, opts.contactId))
  if (opts.companyId) conditions.push(eq(orders.companyId, opts.companyId))
  if (opts.status) conditions.push(eq(orders.status, opts.status))
  if (opts.channel) conditions.push(eq(orders.channel, opts.channel))
  if (opts.from) conditions.push(gte(orders.orderedAt, opts.from))
  if (opts.to) conditions.push(lt(orders.orderedAt, opts.to))
  const where = and(...conditions)
  const rows = await tx
    .select(columns)
    .from(orders)
    .leftJoin(contacts, eq(contacts.id, orders.contactId))
    .leftJoin(companies, eq(companies.id, orders.companyId))
    .where(where)
    .orderBy(desc(orders.orderedAt), asc(orders.id))
    .limit(opts.pageSize)
    .offset((Math.max(opts.page, 1) - 1) * opts.pageSize)
  const [agg] = await tx
    .select({ total: count(), sumCents: sum(orders.totalCents) })
    .from(orders)
    .where(and(where, eq(orders.status, opts.status ?? 'completed')))
  const [{ all }] = await tx.select({ all: count() }).from(orders).where(where)
  return { rows, total: all, sumCents: Number(agg?.sumCents ?? 0) }
}

export async function getOrder(tx: Tx, accountId: string, id: string): Promise<(OrderRow & { lines: OrderLineRow[] }) | null> {
  const [o] = await tx
    .select(columns)
    .from(orders)
    .leftJoin(contacts, eq(contacts.id, orders.contactId))
    .leftJoin(companies, eq(companies.id, orders.companyId))
    .where(and(eq(orders.accountId, accountId), eq(orders.id, id)))
  if (!o) return null
  const lines = await tx
    .select({ id: orderLines.id, productId: orderLines.productId, name: orderLines.name, quantity: orderLines.quantity, unitPriceCents: orderLines.unitPriceCents, isReward: orderLines.isReward })
    .from(orderLines)
    .where(eq(orderLines.orderId, id))
    .orderBy(asc(orderLines.position))
  return { ...o, lines }
}
