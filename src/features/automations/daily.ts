import 'server-only'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb, type Tx } from '@/db/client'
import { automationRunsState, automations } from '@/db/schema'
import { romeDay, utcToRomeLocal } from '@/lib/rome-time'
import { enroll, type AutomationRow } from './engine'
import { DAILY_TRIGGERS, triggerSchema, type Trigger } from './schema'
import { purgeSignals } from './signals'

// The starts at a date or for an absence (design §6.2), checked once a day at 6:00 Rome time.

export const DAILY_HOUR = 6

/** A calendar day moved by `days` ("2027-02-28" + 1 → "2027-03-01"). */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0

/**
 * The (month, day) pairs that fall on a calendar day for a yearly date: on 28 February of a year that is not
 * a leap year, 29 February counts too.
 */
export function monthDaysOn(day: string): [number, number][] {
  const [y, m, d] = day.split('-').map(Number)
  return m === 2 && d === 28 && !isLeap(y)
    ? [
        [2, 28],
        [2, 29],
      ]
    : [[m, d]]
}

/** A yearly date, as SQL month and day, matches one of the pairs. */
const onPairs = (month: ReturnType<typeof sql>, day: ReturnType<typeof sql>, pairs: [number, number][]) =>
  sql.join(
    pairs.map(([m, d]) => sql`(${month} = ${m} and ${day} = ${d})`),
    sql` or `,
  )

export type Hit = { contactId: string; entryKey?: string; context: Record<string, unknown> }

/** The people a daily start finds today. */
export async function candidates(tx: Tx, accountId: string, t: Trigger, today: string): Promise<Hit[]> {
  const rows = <T>(q: ReturnType<typeof sql>) => tx.execute(q) as unknown as Promise<T[]>
  switch (t.type) {
    case 'birthday': {
      const date = addDays(today, t.daysBefore)
      const pairs = monthDaysOn(date)
      const found = await rows<{ id: string }>(sql`
        select c.id from contacts c left join loyalty_cards lc on lc.contact_id = c.id and lc.account_id = c.account_id
        where c.account_id = ${accountId} and c.deleted_at is null and c.email is not null
          and (${onPairs(sql`coalesce(extract(month from c.birth_date)::int, lc.birthday_month)`, sql`coalesce(extract(day from c.birth_date)::int, lc.birthday_day)`, pairs)})`)
      return found.map(r => ({ contactId: r.id, entryKey: date.slice(0, 4), context: { date } }))
    }
    case 'anniversary': {
      const date = addDays(today, t.daysBefore)
      const pairs = monthDaysOn(date)
      const year = Number(date.slice(0, 4))
      const since =
        t.of === 'loyalty'
          ? sql`(select (lc.enrolled_at at time zone 'Europe/Rome')::date from loyalty_cards lc where lc.contact_id = c.id and lc.account_id = c.account_id)`
          : sql`(select min((o.ordered_at at time zone 'Europe/Rome')::date) from orders o where o.contact_id = c.id and o.account_id = c.account_id and o.status = 'completed')`
      const found = await rows<{ id: string; since: string }>(sql`
        select id, since::text from (select c.id, ${since} as since from contacts c
          where c.account_id = ${accountId} and c.deleted_at is null and c.email is not null) x
        where since is not null and extract(year from since)::int < ${year}
          and (${onPairs(sql`extract(month from since)::int`, sql`extract(day from since)::int`, pairs)})`)
      return found.map(r => ({ contactId: r.id, entryKey: date.slice(0, 4), context: { date, years: year - Number(r.since.slice(0, 4)) } }))
    }
    case 'date_field': {
      const date = addDays(today, t.daysBefore)
      const value = sql`(case when c.custom->>${t.fieldKey} ~ '^\\d{4}-\\d{2}-\\d{2}' then left(c.custom->>${t.fieldKey}, 10)::date end)`
      const match = t.yearly ? onPairs(sql`extract(month from v)::int`, sql`extract(day from v)::int`, monthDaysOn(date)) : sql`v = ${date}::date`
      const found = await rows<{ id: string }>(sql`
        select id from (select c.id, ${value} as v from contacts c
          where c.account_id = ${accountId} and c.deleted_at is null and c.email is not null) x
        where v is not null and (${match})`)
      return found.map(r => ({ contactId: r.id, entryKey: t.yearly ? date.slice(0, 4) : date, context: { date } }))
    }
    case 'no_order_for': {
      const lastDay = addDays(today, -t.days)
      const found = await rows<{ id: string }>(sql`
        select c.id from contacts c
        where c.account_id = ${accountId} and c.deleted_at is null and c.email is not null
          and (select max((o.ordered_at at time zone 'Europe/Rome')::date) from orders o
               where o.contact_id = c.id and o.account_id = c.account_id and o.status = 'completed') = ${lastDay}::date`)
      // The key is the day of the last order: who buys again and then disappears again can enter again.
      return found.map(r => ({ contactId: r.id, entryKey: lastDay, context: { lastOrderDay: lastDay } }))
    }
    case 'inactive_email': {
      const found = await rows<{ contact_id: string; last_id: string }>(sql`
        select contact_id, (array_agg(id order by sent_at desc))[1]::text as last_id from (
          select contact_id, id, sent_at, opened_at, first_click_at,
                 row_number() over (partition by contact_id order by sent_at desc) as rn
          from email_messages
          where account_id = ${accountId} and contact_id is not null and kind in ('campaign', 'automation')
            and status in ('sent', 'delivered') and sent_at is not null
        ) x
        where rn <= ${t.emails}
        group by contact_id
        having count(*) = ${t.emails} and bool_and(opened_at is null and first_click_at is null)`)
      return found.map(r => ({ contactId: r.contact_id, entryKey: r.last_id, context: { lastEmailId: r.last_id } }))
    }
    case 'quote_no_reply': {
      // Sent exactly N days ago (Rome) and still without an answer: once per quote, so once per version.
      const sentDay = addDays(today, -t.days)
      const found = await rows<{ id: string; contact_id: string; deal_id: string | null; year: number; number: number; version: number }>(sql`
        select q.id, q.contact_id, q.deal_id, q.year, q.number, q.version from quotes q
        join contacts c on c.id = q.contact_id and c.account_id = q.account_id and c.deleted_at is null
        where q.account_id = ${accountId} and q.deleted_at is null and q.status = 'sent'
          and (q.sent_at at time zone 'Europe/Rome')::date = ${sentDay}::date`)
      return found.map(r => ({
        contactId: r.contact_id,
        entryKey: `quote:${r.id}`,
        context: { quoteId: r.id, dealId: r.deal_id, number: `${r.year}-${String(r.number).padStart(3, '0')}${r.version > 1 ? ` v${r.version}` : ''}` },
      }))
    }
    case 'deal_stuck': {
      // Open and in the same stage since exactly N days (Rome): once per stage the deal reaches.
      const sinceDay = addDays(today, -t.days)
      const found = await rows<{ id: string; contact_id: string; stage_id: string; title: string; changed: string }>(sql`
        select d.id, d.contact_id, d.stage_id, d.title, d.stage_changed_at::text as changed from deals d
        join sales_stages s on s.id = d.stage_id and s.kind = 'open'
        join contacts c on c.id = d.contact_id and c.account_id = d.account_id and c.deleted_at is null
        where d.account_id = ${accountId} and d.deleted_at is null
          and (d.stage_changed_at at time zone 'Europe/Rome')::date = ${sinceDay}::date`)
      return found.map(r => ({
        contactId: r.contact_id,
        entryKey: `deal:${r.id}:${r.stage_id}:${r.changed}`,
        context: { dealId: r.id, stageId: r.stage_id, dealTitle: r.title },
      }))
    }
    case 'contract_ending': {
      // An active contract that ends exactly in N days (Rome), for its person with an email: once per end date.
      const endDay = addDays(today, t.days)
      const found = await rows<{ id: string; contact_id: string; title: string; ends_on: string }>(sql`
        select k.id, k.contact_id, k.title, k.ends_on::text from contracts k
        join contacts c on c.id = k.contact_id and c.account_id = k.account_id and c.deleted_at is null and c.email is not null
        where k.account_id = ${accountId} and k.status = 'active' and k.ends_on = ${endDay}::date
          ${t.kind ? sql`and k.kind = ${t.kind}` : sql``}`)
      return found.map(r => ({
        contactId: r.contact_id,
        entryKey: `contract:${r.id}:${r.ends_on}`,
        context: { contractId: r.id, contractTitle: r.title, endsOn: r.ends_on },
      }))
    }
    case 'event_date': {
      // Before: the day it starts is today + N; after: the day it ended is today − N (Rome). Once per event.
      const day = t.when === 'before' ? addDays(today, t.days) : addDays(today, -t.days)
      const column = t.when === 'before' ? sql`e.starts_on` : sql`e.ends_on`
      const found = await rows<{ contact_id: string; event_id: string; name: string }>(sql`
        select ep.contact_id, e.id as event_id, e.name from event_people ep
        join events e on e.id = ep.event_id and e.account_id = ep.account_id
        join contacts c on c.id = ep.contact_id and c.account_id = ep.account_id and c.deleted_at is null and c.email is not null
        where ep.account_id = ${accountId} and ${column} = ${day}::date
          and ep.status in (${sql.join(
            t.statuses.map(x => sql`${x}`),
            sql`, `,
          )})
          ${t.eventId ? sql`and e.id = ${t.eventId}` : sql``}`)
      return found.map(r => ({ contactId: r.contact_id, entryKey: `event:${r.event_id}`, context: { eventId: r.event_id, eventName: r.name, date: day } }))
    }
    default:
      return []
  }
}

/** Makes enter, in every automation switched on with a start at a date or for an absence, who is due today. */
export async function runDaily(now: Date): Promise<{ entered: number }> {
  const today = romeDay(now)
  const active = await adminDb
    .select()
    .from(automations)
    .where(
      and(
        eq(automations.status, 'active'),
        inArray(automations.kind, ['sequence', 'trigger']),
        sql`${automations.trigger}->>'type' in ${DAILY_TRIGGERS}`,
        // An account in read-only (plan tappa 8, Task 5) works like a pause: nobody enters.
        sql`public.account_writable(${automations.accountId})`,
      ),
    )
  let entered = 0
  for (const a of active) {
    const t = triggerSchema.safeParse(a.trigger)
    if (!t.success) continue
    try {
      entered += await withMailDb(a.accountId, async tx => {
        let n = 0
        for (const hit of await candidates(tx, a.accountId, t.data, today)) {
          if ((await enroll(tx, a as AutomationRow, hit.contactId, { entryKey: hit.entryKey, context: hit.context, now })) === 'entered') n++
        }
        return n
      })
    } catch (e) {
      console.error(`[automazioni] controllo giornaliero non riuscito per ${a.id}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return { entered }
}

/**
 * Runs the daily check once a day, from 6:00 Rome time. The day done is written in automation_runs_state before
 * starting: a restart or a second worker does not repeat it (and entering twice is refused anyway by the entry key).
 */
export async function maybeRunDaily(now: Date): Promise<boolean> {
  if (Number(utcToRomeLocal(now).slice(11, 13)) < DAILY_HOUR) return false
  const today = romeDay(now)
  const claimed = await adminDb
    .insert(automationRunsState)
    .values({ key: 'daily', value: today, updatedAt: now })
    .onConflictDoUpdate({ target: automationRunsState.key, set: { value: today, updatedAt: now }, setWhere: sql`${automationRunsState.value} < ${today}` })
    .returning({ key: automationRunsState.key })
  if (claimed.length === 0) return false
  await runDaily(now)
  await purgeSignals(now)
  return true
}
