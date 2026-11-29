import 'server-only'
import { requireAutomationsPlan } from '@/features/billing/limits'
import { createHash } from 'node:crypto'
import { and, eq, inArray, ne, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { asMailRole, withUserDb, type Tx } from '@/db/client'
import { automationEnrollments, automations, emailSuppressions } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { readPayload, signPayload } from '@/features/campaigns/send'
import { resolveAudience } from '@/features/campaigns/audience'
import { overWeeklyAdvice, weeklyAdviceOf } from '@/features/email/weekly-advice'
import { currentConsentStatus } from '@/features/gdpr/consents'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { romeDay } from '@/lib/rome-time'
import type { ServiceCtx } from '@/lib/service-ctx'
import { scheduleSchema, type Schedule } from './cadence'
import { addDays, candidates } from './daily'
import { enroll } from './engine'
import { DAILY_TRIGGERS, LIMITS, flatten, triggerSchema, validateAutomation, type Step, type Trigger } from './schema'
import { getAutomation, validationCtxFor, type AutomationEmailRow, type AutomationRow } from './service'

// Before switching on (design §6.5): who would enter today and who is left out and why, the weekly advice, the
// emails a month; a signed token proves the summary was seen for this very schema.

const SUMMARY_VALID_MS = 30 * 60_000

export type Excluded = { noConsent: number; blocked: number; already: number; noEmail: number; inTrash: number; unsubscribed: number }

export type ActivationSummary = {
  /** null: a start on an event or a segment, where people enter from now on. */
  today: number | null
  excluded: Excluded
  overAdvice: number
  weeklyAdvice: number
  /** Emails a month, estimated from the last 90 days (null when it cannot be guessed). */
  monthlyEmails: number | null
  /** What still has to be fixed before switching on. */
  errors: string[]
  /** Automations switched on in the account, this one excluded. */
  activeCount: number
  token: string
}

type Payload = { a: string; f: string; e: number }

/** What the person confirmed: start, steps, re-entry, cadence and the emails, exactly as they were. */
function fingerprint(a: AutomationRow, emails: AutomationEmailRow[]): string {
  const mails = emails.map(e => [e.id, e.subject, e.preheader ?? null, e.blocks]).sort((x, y) => String(x[0]).localeCompare(String(y[0])))
  return createHash('sha256')
    .update(JSON.stringify([a.kind, a.trigger, a.steps, a.reentry, a.reentryDays, a.schedule, mails]))
    .digest('base64url')
}

/** The most emails one person can get from the steps (the longer side of each "if… then…"). */
export function emailsPerPerson(steps: Step[]): number {
  return steps.reduce((n, s) => n + (s.type === 'email' ? 1 : s.type === 'branch' ? Math.max(emailsPerPerson(s.yes), emailsPerPerson(s.no)) : 0), 0)
}

const ISSUES_A_MONTH = (s: Schedule) => (s.every === 'week' ? 4.3 : 1)

async function one(tx: Tx, q: ReturnType<typeof sql>): Promise<number> {
  const rows = (await tx.execute(q)) as unknown as { n: number | string | null }[]
  return Number(rows[0]?.n ?? 0)
}

/** How many people a month enter, from the last 90 days or from the dates on the cards (null when unknown). */
async function entriesAMonth(tx: Tx, accountId: string, t: Trigger, today: string): Promise<number | null> {
  const live = sql`c.account_id = ${accountId} and c.deleted_at is null and c.email is not null`
  switch (t.type) {
    case 'list_joined':
      return (
        (await one(
          tx,
          sql`select count(*) as n from list_subscriptions where account_id = ${accountId} and list_id = ${t.listId} and subscribed_at >= now() - interval '90 days'`,
        )) / 3
      )
    case 'order_completed':
      return (
        (await one(
          tx,
          sql`select count(*) as n from orders where account_id = ${accountId} and status = 'completed' and ordered_at >= now() - interval '90 days'`,
        )) / 3
      )
    case 'first_order':
      return (
        (await one(
          tx,
          sql`select count(*) as n from (select contact_id, min(ordered_at) as first from orders where account_id = ${accountId} and status = 'completed' group by contact_id) x where first >= now() - interval '90 days'`,
        )) / 3
      )
    case 'birthday':
      return (
        (await one(
          tx,
          sql`select count(*) as n from contacts c left join loyalty_cards lc on lc.contact_id = c.id and lc.account_id = c.account_id
              where ${live} and (c.birth_date is not null or lc.birthday_month is not null)`,
        )) / 12
      )
    case 'anniversary':
      return (
        (await one(
          tx,
          t.of === 'loyalty'
            ? sql`select count(*) as n from contacts c join loyalty_cards lc on lc.contact_id = c.id and lc.account_id = c.account_id where ${live}`
            : sql`select count(*) as n from contacts c where ${live} and exists (select 1 from orders o where o.contact_id = c.id and o.account_id = c.account_id and o.status = 'completed')`,
        )) / 12
      )
    case 'date_field': {
      const has = sql`c.custom->>${t.fieldKey} ~ '^\\d{4}-\\d{2}-\\d{2}'`
      if (t.yearly) return (await one(tx, sql`select count(*) as n from contacts c where ${live} and ${has}`)) / 12
      return one(
        tx,
        sql`select count(*) as n from contacts c where ${live} and ${has} and left(c.custom->>${t.fieldKey}, 10)::date between ${today}::date and ${addDays(today, 30)}::date`,
      )
    }
    case 'no_order_for':
      return one(
        tx,
        sql`select count(*) as n from (select contact_id, max((ordered_at at time zone 'Europe/Rome')::date) as last from orders
            where account_id = ${accountId} and status = 'completed' group by contact_id) x
            where last > ${addDays(today, -t.days - 30)}::date and last <= ${addDays(today, -t.days)}::date`,
      )
    default:
      return null
  }
}

class DryRun extends Error {}

/** Who a start on a date or an absence would make enter today, without making anyone enter. */
async function wouldEnterToday(tx: Tx, a: AutomationRow, t: Trigger, now: Date): Promise<{ ids: string[]; excluded: Excluded }> {
  const excluded: Excluded = { noConsent: 0, blocked: 0, already: 0, noEmail: 0, inTrash: 0, unsubscribed: 0 }
  const hits = await candidates(tx, a.accountId, t, romeDay(now))
  const sends = flatten(a.steps as Step[]).some(s => s.type === 'email')
  const open: { contactId: string; entryKey?: string; context: Record<string, unknown> }[] = []
  for (const h of hits) {
    if (sends && (await currentConsentStatus(tx, a.accountId, h.contactId, 'email_marketing')) !== 'granted') excluded.noConsent++
    else open.push(h)
  }
  // The blocklist of addresses is read by the system (users never see it).
  const emails = open.length
    ? ((await tx.execute(
        sql`select id, lower(trim(email)) as email from contacts where account_id = ${a.accountId} and id in ${open.map(h => h.contactId)}`,
      )) as unknown as {
        id: string
        email: string
      }[])
    : []
  const blocked = new Set(
    emails.length
      ? (
          await adminDb
            .select({ email: emailSuppressions.email })
            .from(emailSuppressions)
            .where(
              inArray(
                emailSuppressions.email,
                emails.map(e => e.email),
              ),
            )
        ).map(r => r.email)
      : [],
  )
  const blockedIds = new Set(emails.filter(e => blocked.has(e.email)).map(e => e.id))
  const ids: string[] = []
  // Entering is tried in a savepoint that is then undone: the rules of re-entry are exactly those of the engine.
  try {
    await tx.transaction(async sp => {
      for (const h of open) {
        if (blockedIds.has(h.contactId)) {
          excluded.blocked++
          continue
        }
        const r = await enroll(sp, a, h.contactId, { entryKey: h.entryKey, context: h.context, now })
        if (r === 'entered') ids.push(h.contactId)
        else excluded.already++
      }
      throw new DryRun()
    })
  } catch (e) {
    if (!(e instanceof DryRun)) throw e
  }
  return { ids, excluded }
}

export async function activationSummaryFor(ctx: ServiceCtx, id: string, now = new Date()): Promise<ActionResult<ActivationSummary>> {
  const denied = requirePermission(ctx, 'automations', 'send') ?? (await requireAutomationsPlan(ctx.accountId))
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const found = await getAutomation(tx, ctx.accountId, id)
    if (!found) return fail('Automazione non trovata', 'not_found')
    const a = found.automation
    const check = validateAutomation({ kind: a.kind, trigger: a.trigger, steps: a.steps }, await validationCtxFor(tx, ctx.accountId, id, ctx.role))
    const errors = check.ok ? [] : check.errors.map(e => e.message)
    if (a.kind === 'newsletter' && !scheduleSchema.safeParse(a.schedule).success) errors.push('Scegli quando esce la newsletter')
    const [{ n: activeCount }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(automations)
      .where(and(eq(automations.accountId, ctx.accountId), inArray(automations.status, ['active', 'paused']), ne(automations.id, id)))
    const parsed = triggerSchema.safeParse(a.trigger)
    const steps = a.steps as Step[]
    const result = await asMailRole(tx, ctx.accountId, async () => {
      let today: number | null = null
      let excluded: Excluded = { noConsent: 0, blocked: 0, already: 0, noEmail: 0, inTrash: 0, unsubscribed: 0 }
      let ids: string[] = []
      let monthly: number | null = null
      if (parsed.success && a.kind === 'newsletter' && parsed.data.type === 'audience') {
        const aud = await resolveAudience(
          tx,
          ctx.accountId,
          { lists: parsed.data.lists, segments: parsed.data.segments, excludeLists: [], excludeSegments: [] },
          now,
        )
        ids = aud.recipients.map(r => r.contactId)
        today = ids.length
        const x = aud.excluded
        excluded = { ...excluded, noConsent: x.noConsent, blocked: x.blocked, noEmail: x.noEmail, inTrash: x.inTrash, unsubscribed: x.unsubscribed }
        const s = scheduleSchema.safeParse(a.schedule)
        monthly = s.success ? Math.round(ids.length * ISSUES_A_MONTH(s.data)) : null
      } else if (parsed.success) {
        if (DAILY_TRIGGERS.includes(parsed.data.type)) {
          const w = await wouldEnterToday(tx, a, parsed.data, now)
          ids = w.ids
          today = ids.length
          excluded = w.excluded
        }
        const entries = await entriesAMonth(tx, ctx.accountId, parsed.data, romeDay(now))
        monthly = entries === null ? null : Math.round(entries * emailsPerPerson(steps))
      }
      const sendsEmails = a.kind === 'newsletter' || emailsPerPerson(steps) > 0
      const busy = sendsEmails ? await overWeeklyAdvice(tx, ctx.accountId, ids, now) : []
      return { today, excluded, monthly, overAdvice: busy.length, weeklyAdvice: await weeklyAdviceOf(tx, ctx.accountId) }
    })
    return ok({
      today: result.today,
      excluded: result.excluded,
      overAdvice: result.overAdvice,
      weeklyAdvice: result.weeklyAdvice,
      monthlyEmails: result.monthly,
      errors,
      activeCount,
      token: signPayload({ a: a.id, f: fingerprint(a, found.emails), e: now.getTime() + SUMMARY_VALID_MS } satisfies Payload),
    })
  })
}

/** Switches on (or on again, after it was switched off) only what the summary showed. */
export async function activateFor(ctx: ServiceCtx, id: string, token: string, now = new Date()): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'automations', 'send') ?? (await requireAutomationsPlan(ctx.accountId))
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const found = await getAutomation(tx, ctx.accountId, id)
    if (!found) return fail('Automazione non trovata', 'not_found')
    const a = found.automation
    if (a.status === 'active' || a.status === 'paused') return fail('L’automazione è già accesa', 'conflict')
    const p = readPayload<Payload>(token)
    if (!p || p.a !== a.id || p.e < now.getTime()) return fail('Rivedi il riepilogo prima di accendere', 'invalid')
    if (p.f !== fingerprint(a, found.emails)) return fail('L’automazione è cambiata dopo il riepilogo: rivedilo', 'invalid')
    const check = validateAutomation({ kind: a.kind, trigger: a.trigger, steps: a.steps }, await validationCtxFor(tx, ctx.accountId, id, ctx.role))
    if (!check.ok) return fail(`Prima di accenderla: ${check.errors[0].message}`, 'invalid')
    if (a.kind === 'newsletter' && !scheduleSchema.safeParse(a.schedule).success) return fail('Scegli quando esce la newsletter', 'invalid')
    // One at a time per account, so that two switches on together do not pass the limit.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`automations-on:${ctx.accountId}`}))`)
    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(automations)
      .where(and(eq(automations.accountId, ctx.accountId), inArray(automations.status, ['active', 'paused']), ne(automations.id, id)))
    if (n >= LIMITS.activePerAccount)
      return fail(`Puoi avere al massimo ${LIMITS.activePerAccount} automazioni accese: spegnine una prima di accendere questa`, 'conflict')
    await tx.update(automations).set({ status: 'active', activatedAt: now, activatedBy: ctx.userId, updatedAt: now }).where(eq(automations.id, id))
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'automation_activated',
      entityType: 'automation',
      entityId: id,
      details: { name: a.name, version: a.version },
    })
    return ok(null)
  })
}

async function changeStatus(
  ctx: ServiceCtx,
  id: string,
  from: AutomationRow['status'][],
  to: AutomationRow['status'],
  action: 'automation_paused' | 'automation_resumed' | 'automation_off',
  now: Date,
): Promise<ActionResult<{ exited: number }>> {
  const denied = requirePermission(ctx, 'automations', 'send') ?? (to === 'active' ? await requireAutomationsPlan(ctx.accountId) : null)
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const found = await getAutomation(tx, ctx.accountId, id)
    if (!found) return fail('Automazione non trovata', 'not_found')
    const a = found.automation
    if (!from.includes(a.status)) return fail('Lo stato dell’automazione è cambiato: ricarica la pagina', 'conflict')
    // On resume the segments are looked at again from zero: who entered them during the pause does not enter.
    const set = to === 'active' ? { status: to, activatedAt: now, updatedAt: now } : { status: to, updatedAt: now }
    await tx.update(automations).set(set).where(eq(automations.id, id))
    let exited = 0
    if (to === 'off')
      exited = await asMailRole(tx, ctx.accountId, async () => {
        const rows = await tx
          .update(automationEnrollments)
          .set({ status: 'exited', exitReason: 'Automazione spenta', finishedAt: now, claimedAt: null, nextStepId: null })
          .where(and(eq(automationEnrollments.automationId, id), eq(automationEnrollments.status, 'active')))
          .returning({ id: automationEnrollments.id })
        return rows.length
      })
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action,
      entityType: 'automation',
      entityId: id,
      details: to === 'off' ? { name: a.name, exited } : { name: a.name },
    })
    return ok({ exited })
  })
}

/** Nothing leaves and who is inside waits; what happens during the pause does not make anyone enter. */
export const pauseFor = (ctx: ServiceCtx, id: string, now = new Date()) => changeStatus(ctx, id, ['active'], 'paused', 'automation_paused', now)
export const resumeFor = (ctx: ServiceCtx, id: string, now = new Date()) => changeStatus(ctx, id, ['paused'], 'active', 'automation_resumed', now)
/** Who is inside goes out and nobody enters any more; it can be switched on again from its summary. */
export const turnOffFor = (ctx: ServiceCtx, id: string, now = new Date()) => changeStatus(ctx, id, ['active', 'paused'], 'off', 'automation_off', now)

/** How many are inside now (said before switching off). */
export async function insideNow(tx: Tx, automationId: string): Promise<number> {
  const [{ n }] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(automationEnrollments)
    .where(and(eq(automationEnrollments.automationId, automationId), eq(automationEnrollments.status, 'active')))
  return n
}

export type ContactEnrollment = { id: string; automationId: string; name: string; enteredAt: Date }

/** The automations a person is inside now (the Email section of the card). */
export async function enrollmentsOfContact(tx: Tx, accountId: string, contactId: string): Promise<ContactEnrollment[]> {
  return tx
    .select({ id: automationEnrollments.id, automationId: automations.id, name: automations.name, enteredAt: automationEnrollments.enteredAt })
    .from(automationEnrollments)
    .innerJoin(automations, eq(automations.id, automationEnrollments.automationId))
    .where(and(eq(automationEnrollments.accountId, accountId), eq(automationEnrollments.contactId, contactId), eq(automationEnrollments.status, 'active')))
    .orderBy(automationEnrollments.enteredAt)
}

/** "Togli da questa automazione": the person goes out and receives nothing more from it. */
export async function exitEnrollmentFor(ctx: ServiceCtx, enrollmentId: string, now = new Date()): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'automations', 'send')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const [e] = await tx
      .select({ id: automationEnrollments.id })
      .from(automationEnrollments)
      .where(and(eq(automationEnrollments.accountId, ctx.accountId), eq(automationEnrollments.id, enrollmentId), eq(automationEnrollments.status, 'active')))
    if (!e) return fail('Questa persona non è più dentro l’automazione', 'not_found')
    await asMailRole(tx, ctx.accountId, () =>
      tx
        .update(automationEnrollments)
        .set({ status: 'exited', exitReason: 'Tolta a mano', finishedAt: now, claimedAt: null, nextStepId: null })
        .where(and(eq(automationEnrollments.id, enrollmentId), eq(automationEnrollments.status, 'active'))),
    )
    return ok(null)
  })
}
