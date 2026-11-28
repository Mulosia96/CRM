import 'server-only'
import { and, eq, gte, isNotNull, sql, type SQL } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { automationEnrollments, contacts, emailMessages } from '@/db/schema'
import { attributedSales, OUTCOME_FILTER } from '@/features/campaigns/report'
import { requirePermission, type RoleGrant } from '@/features/members/permissions'
import { saveSegmentFor } from '@/features/segments/service'
import { fail, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { getAutomation } from './service'

// The results of an automation (design §6.7): who entered, is inside, finished or went out and why, how each
// email did, the sales it brought, week by week.

export type Period = '30' | '90' | 'all'
export const PERIODS: Period[] = ['30', '90', 'all']

export type EmailResult = {
  emailId: string
  name: string
  sent: number
  clicked: number
  clickRate: number
  unsubscribed: number
  skipped: { reason: string; n: number }[]
}

export type AutomationReport = {
  entered: number
  inside: number
  done: number
  exited: { reason: string; n: number }[]
  emails: EmailResult[]
  sales?: { orders: number; totalCents: number }
  weeks: { week: string; entered: number; sent: number }[]
}

const since = (p: Period, now: Date) => (p === 'all' ? null : new Date(now.getTime() - Number(p) * 86_400_000))

export async function automationReport(
  tx: Tx,
  accountId: string,
  id: string,
  role: RoleGrant,
  period: Period = '30',
  now = new Date(),
): Promise<AutomationReport> {
  const from = since(period, now)
  const enrolled = and(
    eq(automationEnrollments.accountId, accountId),
    eq(automationEnrollments.automationId, id),
    from ? gte(automationEnrollments.enteredAt, from) : undefined,
  )
  const count = (f: SQL) => sql<number>`count(*) filter (where ${f})::int`
  const [people] = await tx
    .select({
      entered: sql<number>`count(*)::int`,
      inside: count(sql`${automationEnrollments.status} = 'active'`),
      done: count(sql`${automationEnrollments.status} = 'done'`),
    })
    .from(automationEnrollments)
    .where(enrolled)
  const exited = await tx
    .select({ reason: sql<string>`coalesce(${automationEnrollments.exitReason}, 'Altro')`, n: sql<number>`count(*)::int` })
    .from(automationEnrollments)
    .where(and(enrolled, eq(automationEnrollments.status, 'exited')))
    .groupBy(sql`1`)
    .orderBy(sql`2 desc`)

  const mails = and(
    eq(emailMessages.accountId, accountId),
    eq(emailMessages.automationId, id),
    eq(emailMessages.kind, 'automation'),
    from ? gte(emailMessages.queuedAt, from) : undefined,
  )
  const emailKey = sql<string>`${emailMessages.body}->>'automationEmailId'`
  const perEmail = await tx
    .select({
      emailId: emailKey,
      sent: count(OUTCOME_FILTER.sent),
      delivered: count(OUTCOME_FILTER.delivered),
      clicked: count(OUTCOME_FILTER.clicked),
      unsubscribed: count(OUTCOME_FILTER.unsubscribed),
    })
    .from(emailMessages)
    .where(mails)
    .groupBy(emailKey)
  const skipped = await tx
    .select({ emailId: emailKey, reason: sql<string>`coalesce(${emailMessages.skipReason}, 'Altro')`, n: sql<number>`count(*)::int` })
    .from(emailMessages)
    .where(and(mails, OUTCOME_FILTER.skipped))
    .groupBy(emailKey, sql`2`)
  const found = await getAutomation(tx, accountId, id)
  const emails: EmailResult[] = (found?.emails ?? []).map(e => {
    const r = perEmail.find(x => x.emailId === e.id)
    const base = r ? (r.delivered > 0 ? r.delivered : r.sent) : 0
    return {
      emailId: e.id,
      name: e.name,
      sent: r?.sent ?? 0,
      clicked: r?.clicked ?? 0,
      clickRate: base > 0 ? (r?.clicked ?? 0) / base : 0,
      unsubscribed: r?.unsubscribed ?? 0,
      skipped: skipped.filter(s => s.emailId === e.id).map(s => ({ reason: s.reason, n: s.n })),
    }
  })

  // Week by week (Monday, Rome time), the last 12 weeks.
  const weeks = (await tx.execute(sql`
    with w as (select generate_series(date_trunc('week', (${now.toISOString()}::timestamptz at time zone 'Europe/Rome')) - interval '11 weeks',
                                      date_trunc('week', (${now.toISOString()}::timestamptz at time zone 'Europe/Rome')), interval '1 week')::date as week)
    select w.week::text as week,
      (select count(*)::int from automation_enrollments e where e.account_id = ${accountId} and e.automation_id = ${id}
         and date_trunc('week', e.entered_at at time zone 'Europe/Rome')::date = w.week) as entered,
      (select count(*)::int from email_messages m where m.account_id = ${accountId} and m.automation_id = ${id} and m.kind = 'automation'
         and m.status in ('sent','delivered','bounced','complained')
         and date_trunc('week', coalesce(m.sent_at, m.queued_at) at time zone 'Europe/Rome')::date = w.week) as sent
    from w order by w.week`)) as unknown as { week: string; entered: number; sent: number }[]

  return {
    entered: people.entered,
    inside: people.inside,
    done: people.done,
    exited,
    emails,
    sales: await attributedSales(tx, accountId, [], role, [id]),
    weeks,
  }
}

/** A number of the results that opens the list of its people. */
export type PeopleKey = 'entered' | 'inside' | 'done' | 'exited' | `sent:${string}` | `clicked:${string}` | `unsubscribed:${string}`

export type ReportPerson = { contactId: string; name: string; email: string | null }

const NAME = sql<string>`coalesce(nullif(trim(concat_ws(' ', ${contacts.firstName}, ${contacts.lastName})), ''), ${contacts.email}, '')`

/** The people behind a number (in the period chosen). */
export async function reportPeople(
  tx: Tx,
  accountId: string,
  id: string,
  key: PeopleKey,
  period: Period = '30',
  now = new Date(),
  limit = 100,
): Promise<ReportPerson[]> {
  const from = since(period, now)
  const [what, emailId] = key.split(':') as [string, string | undefined]
  if (['entered', 'inside', 'done', 'exited'].includes(what)) {
    const status = what === 'inside' ? 'active' : what === 'done' ? 'done' : what === 'exited' ? 'exited' : null
    return tx
      .selectDistinct({ contactId: contacts.id, name: NAME, email: contacts.email })
      .from(automationEnrollments)
      .innerJoin(contacts, eq(contacts.id, automationEnrollments.contactId))
      .where(
        and(
          eq(automationEnrollments.accountId, accountId),
          eq(automationEnrollments.automationId, id),
          status ? eq(automationEnrollments.status, status) : undefined,
          from ? gte(automationEnrollments.enteredAt, from) : undefined,
        ),
      )
      .orderBy(NAME)
      .limit(limit)
  }
  const outcome = what === 'sent' || what === 'clicked' || what === 'unsubscribed' ? OUTCOME_FILTER[what] : null
  if (!outcome || !emailId) return []
  return tx
    .selectDistinct({ contactId: contacts.id, name: NAME, email: contacts.email })
    .from(emailMessages)
    .innerJoin(contacts, eq(contacts.id, emailMessages.contactId))
    .where(
      and(
        eq(emailMessages.accountId, accountId),
        eq(emailMessages.automationId, id),
        isNotNull(emailMessages.contactId),
        sql`${emailMessages.body}->>'automationEmailId' = ${emailId}`,
        outcome,
        from ? gte(emailMessages.queuedAt, from) : undefined,
      ),
    )
    .orderBy(NAME)
    .limit(limit)
}

export const isPeopleKey = (k: string): k is PeopleKey => /^(entered|inside|done|exited)$/.test(k) || /^(sent|clicked|unsubscribed):[0-9a-f-]{36}$/i.test(k)

/** "Crea un segmento con queste persone", from a number of the results. */
export async function segmentFromReportFor(ctx: ServiceCtx, id: string, key: string, period: Period, name: string): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'automations', 'view') ?? requirePermission(ctx, 'segments', 'edit')
  if (denied) return denied
  if (!isPeopleKey(key) || !PERIODS.includes(period)) return fail('Elenco non valido', 'invalid')
  const people = await withUserDb(ctx.userId, tx => reportPeople(tx, ctx.accountId, id, key, period, new Date(), 100_000))
  return saveSegmentFor(ctx, { name, objectType: 'contact', kind: 'static', entityIds: people.map(p => p.contactId) })
}
