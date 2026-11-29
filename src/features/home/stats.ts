import 'server-only'
import { and, count, desc, eq, isNull, sql, type SQL } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { accountOccasions, campaigns, companies, consents, contacts, loyaltyCards, orders, type Modules } from '@/db/schema'
import { upcomingOccasions } from '@/features/events/occasions'
import { can, type RoleGrant } from '@/features/members/permissions'
import { openDealsSummary } from '@/features/sales/deals'
import { countSegment, listSegments, type SegmentCount } from '@/features/segments/service'

export type Period = 'oggi' | '30g' | 'anno'
export const PERIODS: Period[] = ['oggi', '30g', 'anno']

export type KpiKey = 'sales' | 'newContacts' | 'members' | 'consenting' | 'openDeals'
export type TodoKey = 'pendingOrders' | 'birthdaysToday' | 'lapsed' | 'scheduledToday' | 'occasions'

export type HomeStats = {
  /** Only the figures the role can see; `sales` in cents; `previous` is the same figure for the period before. */
  kpis: { key: KpiKey; value: number; previous: number | null; count?: number }[]
  /** What the chart shows: completed sales, or new contacts when the role does not see orders. */
  weeklyOf: 'sales' | 'newContacts'
  /** The last 8 weeks, Monday to Sunday in Rome, oldest first. */
  weekly: { weekStart: string; value: number }[]
  /** detail: the time of the first campaign of the day, or the name of the next occasion (with daysLeft). */
  todo: { key: TodoKey; count: number; href: string; detail?: string; daysLeft?: number }[]
  contacts: number
  companies: number
  sources: { source: string; count: number }[]
  /** count is null when the segment's definition no longer works, 'hidden' when it uses data the role cannot see */
  segments: { id: string; name: string; count: SegmentCount }[]
}

const ROME = sql.raw(`'Europe/Rome'`)

/** Start and end of the period and of the one it is compared with. "oggi" is compared with yesterday up to the same hour. */
function windows(period: Period, n: SQL): { start: SQL; prevStart: SQL; prevEnd: SQL } {
  switch (period) {
    case 'oggi': {
      const day = sql`date_trunc('day', ${n} at time zone ${ROME})`
      return {
        start: sql`(${day} at time zone ${ROME})`,
        prevStart: sql`((${day} - interval '1 day') at time zone ${ROME})`,
        prevEnd: sql`(${n} - interval '1 day')`,
      }
    }
    case '30g':
      return { start: sql`(${n} - interval '30 days')`, prevStart: sql`(${n} - interval '60 days')`, prevEnd: sql`(${n} - interval '30 days')` }
    case 'anno':
      return { start: sql`(${n} - interval '12 months')`, prevStart: sql`(${n} - interval '24 months')`, prevEnd: sql`(${n} - interval '12 months')` }
  }
}

/** Rome calendar date of an instant: "2026-11-02". */
function romeDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(d)
}

const toItalian = (iso: string) => iso.split('-').reverse().join('/')

/** Contacts list filtered on people whose last completed order is between two dates (same filter people can build by hand). */
export function lapsedHref(from: string, to: string): string {
  const filter = { match: 'all', conditions: [{ field: 'orders.last_date', op: 'between', value: [toItalian(from), toItalian(to)] }] }
  return `/contatti?filtro=${encodeURIComponent(JSON.stringify(filter))}`
}

const DAY = 86_400_000

/** Numbers for the home dashboard (design 2026-11-02 §3.1). Trash excluded, days and weeks in Rome time; parts switched off in `modules` are left out. */
export async function homeStats(
  tx: Tx,
  accountId: string,
  role: RoleGrant,
  period: Period,
  now: Date = new Date(),
  modules?: Partial<Pick<Modules, 'orders' | 'loyalty' | 'campaigns' | 'events' | 'sales'>>,
): Promise<HomeStats> {
  const n = sql`${now.toISOString()}::timestamptz`
  const { start, prevStart, prevEnd } = windows(period, n)
  const seesContacts = can(role, 'contacts', 'view')
  // One rule everywhere (menu, orders pages, search): orders and sales only with orders.view.
  const seesOrders = (modules?.orders ?? true) && can(role, 'orders', 'view')
  const seesLoyalty = (modules?.loyalty ?? true) && (can(role, 'loyalty_desk', 'view') || can(role, 'loyalty_rules', 'view'))
  const liveContacts = and(eq(contacts.accountId, accountId), isNull(contacts.deletedAt))
  const num = async (q: Promise<{ n: number | string | null }[]>) => Number((await q)[0]?.n ?? 0)

  const sales = (from: SQL, to: SQL) =>
    num(
      tx
        .select({ n: sql<string | null>`sum(${orders.totalCents})` })
        .from(orders)
        .where(and(eq(orders.accountId, accountId), eq(orders.status, 'completed'), sql`${orders.orderedAt} >= ${from} and ${orders.orderedAt} <= ${to}`)),
    )
  const newContacts = (from: SQL, to: SQL) =>
    num(
      tx
        .select({ n: count() })
        .from(contacts)
        .where(and(liveContacts, sql`${contacts.createdAt} >= ${from} and ${contacts.createdAt} <= ${to}`)),
    )
  const members = (at: SQL) =>
    num(
      tx
        .select({ n: count() })
        .from(loyaltyCards)
        .where(and(eq(loyaltyCards.accountId, accountId), sql`${loyaltyCards.enrolledAt} <= ${at}`)),
    )
  // People whose latest email-marketing consent at that moment is "granted".
  const consenting = (at: SQL) =>
    num(
      tx
        .select({ n: count() })
        .from(contacts)
        .where(
          and(
            liveContacts,
            sql`(select ${consents.status} from ${consents} where ${consents.accountId} = ${accountId} and ${consents.contactId} = ${contacts.id} and ${consents.purpose} = 'email_marketing' and ${consents.recordedAt} <= ${at} order by ${consents.recordedAt} desc limit 1) = 'granted'`,
          ),
        ),
    )

  const kpis: HomeStats['kpis'] = []
  if (seesOrders) kpis.push({ key: 'sales', value: await sales(start, n), previous: await sales(prevStart, prevEnd) })
  if (seesContacts) kpis.push({ key: 'newContacts', value: await newContacts(start, n), previous: await newContacts(prevStart, prevEnd) })
  if (seesLoyalty) kpis.push({ key: 'members', value: await members(n), previous: await members(sql`(${start} - interval '1 microsecond')`) })
  if (seesContacts) kpis.push({ key: 'consenting', value: await consenting(n), previous: await consenting(sql`(${start} - interval '1 microsecond')`) })
  // Open deals now (plan tappa 7, Task 9): a figure of the moment, with no comparison.
  if ((modules?.sales ?? true) && can(role, 'sales', 'view')) {
    const open = await openDealsSummary(tx, accountId)
    kpis.push({ key: 'openDeals', value: open.valueCents, previous: null, count: open.count })
  }

  const weeklyOf = seesOrders ? 'sales' : 'newContacts'
  const weekFrom = sql.raw(`(w at time zone 'Europe/Rome')`)
  const weekTo = sql.raw(`((w + interval '1 week') at time zone 'Europe/Rome')`)
  const weekValue =
    weeklyOf === 'sales'
      ? sql`(select coalesce(sum(${orders.totalCents}), 0) from ${orders} where ${orders.accountId} = ${accountId} and ${orders.status} = 'completed' and ${orders.orderedAt} >= ${weekFrom} and ${orders.orderedAt} < ${weekTo})`
      : sql`(select count(*) from ${contacts} where ${contacts.accountId} = ${accountId} and ${contacts.deletedAt} is null and ${contacts.createdAt} >= ${weekFrom} and ${contacts.createdAt} < ${weekTo})`
  const weeks = await tx.execute<{ week_start: string; value: string | number }>(sql`
    select to_char(w, 'YYYY-MM-DD') as week_start, ${weekValue} as value
    from generate_series(
      date_trunc('week', ${n} at time zone ${ROME}) - interval '7 weeks',
      date_trunc('week', ${n} at time zone ${ROME}),
      interval '1 week'
    ) as w
    order by w`)

  const todo: HomeStats['todo'] = []
  if (seesOrders) {
    const pending = await num(
      tx
        .select({ n: count() })
        .from(orders)
        .where(and(eq(orders.accountId, accountId), eq(orders.status, 'pending'))),
    )
    todo.push({ key: 'pendingOrders', count: pending, href: '/ordini?stato=pending' })
  }
  if (seesLoyalty) {
    const birthdays = await num(
      tx
        .select({ n: count() })
        .from(loyaltyCards)
        .where(
          and(
            eq(loyaltyCards.accountId, accountId),
            sql`${loyaltyCards.birthdayDay} = extract(day from ${n} at time zone ${ROME})`,
            sql`${loyaltyCards.birthdayMonth} = extract(month from ${n} at time zone ${ROME})`,
          ),
        ),
    )
    todo.push({ key: 'birthdaysToday', count: birthdays, href: '/fedelta#compleanni' })
  }
  if (seesContacts && seesOrders) {
    // Rome dates, the same the contacts filter compares: last completed order 60–365 days ago.
    const from = romeDate(new Date(now.getTime() - 365 * DAY))
    const to = romeDate(new Date(now.getTime() - 60 * DAY))
    const lapsed = await num(
      tx
        .select({ n: count() })
        .from(contacts)
        .where(
          and(
            liveContacts,
            sql`(select (max(${orders.orderedAt}) at time zone ${ROME})::date from ${orders} where ${orders.accountId} = ${accountId} and ${orders.contactId} = ${contacts.id} and ${orders.status} = 'completed') between ${from}::date and ${to}::date`,
          ),
        ),
    )
    todo.push({ key: 'lapsed', count: lapsed, href: lapsedHref(from, to) })
  }

  if (can(role, 'campaigns', 'view')) {
    // Campaigns that leave later today (Rome): the time of the first one goes in the line.
    const today = romeDate(now)
    const due = await tx
      .select({ at: campaigns.scheduledAt })
      .from(campaigns)
      .where(
        and(
          eq(campaigns.accountId, accountId),
          eq(campaigns.status, 'scheduled'),
          sql`(${campaigns.scheduledAt} at time zone ${ROME})::date = ${today}::date`,
        ),
      )
      .orderBy(campaigns.scheduledAt)
    if (due.length)
      todo.push({
        key: 'scheduledToday',
        count: due.length,
        href: '/campagne?stato=scheduled',
        detail: new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(due[0].at!),
      })
    if ((modules?.campaigns ?? true) || modules?.events) {
      const own = await tx
        .select({ name: accountOccasions.name, month: accountOccasions.month, day: accountOccasions.day })
        .from(accountOccasions)
        .where(eq(accountOccasions.accountId, accountId))
      const next = upcomingOccasions(own, today)
      if (next.length) todo.push({ key: 'occasions', count: next.length, href: '/eventi#occasioni', detail: next[0].name, daysLeft: next[0].daysLeft })
    }
  }

  const [[{ n: contactCount }], [{ n: companyCount }], sources, segs] = await Promise.all([
    tx.select({ n: count() }).from(contacts).where(liveContacts),
    tx
      .select({ n: count() })
      .from(companies)
      .where(and(eq(companies.accountId, accountId), isNull(companies.deletedAt))),
    tx.select({ source: contacts.source, count: count() }).from(contacts).where(liveContacts).groupBy(contacts.source).orderBy(desc(count())),
    can(role, 'segments', 'view') ? listSegments(tx, accountId) : Promise.resolve([]),
  ])
  const segments = []
  for (const s of segs.slice(0, 8)) segments.push({ id: s.id, name: s.name, count: await countSegment(tx, accountId, s.id, role) })

  return {
    kpis,
    weeklyOf,
    weekly: weeks.map(w => ({ weekStart: w.week_start, value: Number(w.value) })),
    todo,
    contacts: contactCount,
    companies: companyCount,
    sources: seesContacts ? sources : [],
    segments,
  }
}
