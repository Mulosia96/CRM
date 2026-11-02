import 'server-only'
import { and, count, desc, eq, gte, inArray, sql, sum } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { contacts, loyaltyCards, loyaltyLedger, loyaltyRewards, orders } from '@/db/schema'
import { createContactFor } from '@/features/contacts/service'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { personName } from '@/lib/format'
import type { ServiceCtx } from '@/lib/service-ctx'
import { getProgram } from './program'
import { levelFor, LEVEL_ORDER, type LevelKey } from './rules'
import { cardStatus, enrollTx, ledgerOf, type CardStatus, type LedgerRow } from './service'
import { requirePermission } from '@/features/members/permissions'

export type DeskCustomer = { id: string; name: string; phone: string | null; status: CardStatus; history: LedgerRow[] }

export async function deskCustomer(tx: Tx, accountId: string, contactId: string): Promise<DeskCustomer | null> {
  const [c] = await tx
    .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, email: contacts.email, phone: contacts.phone })
    .from(contacts)
    .where(and(eq(contacts.accountId, accountId), eq(contacts.id, contactId)))
  if (!c) return null
  return {
    id: c.id,
    name: personName(c) || c.email || c.phone || 'Cliente',
    phone: c.phone,
    status: await cardStatus(tx, accountId, contactId),
    history: await ledgerOf(tx, accountId, contactId, 10),
  }
}

export async function deskCustomerFor(ctx: ServiceCtx, contactId: string): Promise<ActionResult<DeskCustomer>> {
  const denied = requirePermission(ctx, 'loyalty_desk', 'view')
  if (denied) return denied
  const c = await withUserDb(ctx.userId, tx => deskCustomer(tx, ctx.accountId, contactId))
  return c ? ok(c) : fail('Cliente non trovato', 'not_found')
}

export type NewDeskCustomer = { firstName: string; phone: string; email?: string; loyaltyConsent: boolean; emailConsent: boolean }

/** New customer at the counter: created and enrolled in one step (the loyalty consent is required). */
export async function createDeskCustomerFor(ctx: ServiceCtx, input: NewDeskCustomer): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'loyalty_desk', 'edit')
  if (denied) return denied
  if (!input.loyaltyConsent) return fail('Per iscriverlo serve il consenso alla raccolta punti', 'invalid')
  if (input.emailConsent && !input.email?.trim()) return fail('Per le email promozionali serve l’indirizzo email', 'invalid')
  const created = await createContactFor(ctx, {
    firstName: input.firstName,
    phone: input.phone,
    email: input.email,
    consentEmail: input.emailConsent ? { source: 'Raccolto alla cassa' } : undefined,
  })
  if (!created.ok) return created
  await withUserDb(ctx.userId, tx => enrollTx(tx, ctx, created.data.id, 'cassa', { consentSource: 'Raccolto alla cassa' }))
  return ok({ id: created.data.id })
}

export type LoyaltyOverview = {
  members: number
  pointsOutstanding: number
  byLevel: Record<LevelKey, number>
  latest: { id: string; contactId: string; name: string; delta: number; kind: string; label: string; createdAt: Date }[]
}

/** Numbers of the loyalty page. Levels are computed per member from the last 12 months of completed orders. */
export type BirthdayToday = { contactId: string; name: string; points: number; giftUsed: boolean }

/** Card holders whose birthday is today in Rome, with whether this year's gift was already given. */
export async function birthdaysToday(tx: Tx, accountId: string, now: Date = new Date()): Promise<BirthdayToday[]> {
  const n = sql`${now.toISOString()}::timestamptz`
  const rows = await tx
    .select({
      contactId: loyaltyCards.contactId,
      firstName: contacts.firstName,
      lastName: contacts.lastName,
      email: contacts.email,
      usedYear: loyaltyCards.birthdayUsedYear,
      points: sql<number>`(select coalesce(sum(${loyaltyLedger.delta}), 0)::int from ${loyaltyLedger} where ${loyaltyLedger.accountId} = ${accountId} and ${loyaltyLedger.contactId} = ${loyaltyCards.contactId})`,
      year: sql<number>`extract(year from ${n} at time zone 'Europe/Rome')::int`,
    })
    .from(loyaltyCards)
    .innerJoin(contacts, eq(contacts.id, loyaltyCards.contactId))
    .where(
      and(
        eq(loyaltyCards.accountId, accountId),
        sql`${contacts.deletedAt} is null`,
        sql`${loyaltyCards.birthdayDay} = extract(day from ${n} at time zone 'Europe/Rome')`,
        sql`${loyaltyCards.birthdayMonth} = extract(month from ${n} at time zone 'Europe/Rome')`,
      ),
    )
    .orderBy(contacts.firstName)
  return rows.map(r => ({ contactId: r.contactId, name: personName(r) || r.email || 'Cliente', points: r.points, giftUsed: r.usedYear === r.year }))
}

export async function loyaltyOverview(tx: Tx, accountId: string): Promise<LoyaltyOverview> {
  const program = await getProgram(tx, accountId)
  const [{ members }] = await tx.select({ members: count() }).from(loyaltyCards).where(eq(loyaltyCards.accountId, accountId))
  const [{ points }] = await tx
    .select({ points: sum(loyaltyLedger.delta) })
    .from(loyaltyLedger)
    .where(eq(loyaltyLedger.accountId, accountId))
  const stats = await tx
    .select({ contactId: orders.contactId, n: count(), spent: sum(orders.paidCents) })
    .from(orders)
    .innerJoin(loyaltyCards, eq(loyaltyCards.contactId, orders.contactId))
    .where(and(eq(orders.accountId, accountId), eq(orders.status, 'completed'), gte(orders.orderedAt, sql`now() - interval '12 months'`)))
    .groupBy(orders.contactId)
  const byLevel = Object.fromEntries(LEVEL_ORDER.map(l => [l, 0])) as Record<LevelKey, number>
  for (const s of stats) byLevel[levelFor(program, s.n, Number(s.spent ?? 0))]++
  byLevel.nuovo += members - stats.length
  const rows = await tx
    .select({
      id: loyaltyLedger.id,
      contactId: loyaltyLedger.contactId,
      delta: loyaltyLedger.delta,
      kind: loyaltyLedger.kind,
      note: loyaltyLedger.note,
      rewardName: loyaltyRewards.name,
      createdAt: loyaltyLedger.createdAt,
    })
    .from(loyaltyLedger)
    .leftJoin(loyaltyRewards, eq(loyaltyRewards.id, loyaltyLedger.rewardId))
    .where(eq(loyaltyLedger.accountId, accountId))
    .orderBy(desc(loyaltyLedger.createdAt))
    .limit(20)
  const names = rows.length
    ? await tx
        .select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, email: contacts.email })
        .from(contacts)
        .where(inArray(contacts.id, [...new Set(rows.map(r => r.contactId))]))
    : []
  const nameOf = new Map(names.map(n => [n.id, personName(n) || n.email || 'Cliente']))
  return {
    members,
    pointsOutstanding: Number(points ?? 0),
    byLevel,
    latest: rows.map(r => ({ ...r, name: nameOf.get(r.contactId) ?? 'Cliente', label: movementLabel(r) })),
  }
}

export function movementLabel(m: { kind: string; note: string | null; rewardName: string | null }): string {
  switch (m.kind) {
    case 'earn':
      return 'Punti dall’ordine'
    case 'welcome':
      return 'Bonus di benvenuto'
    case 'redeem':
      return `Premio: ${m.rewardName ?? 'premio'}`
    case 'refund':
      return 'Punti restituiti: ordine annullato'
    case 'birthday':
      return `Regalo di compleanno: ${m.rewardName ?? 'regalo'}`
    case 'adjust':
      return `Correzione: ${m.note ?? ''}`
    default:
      return m.kind
  }
}
