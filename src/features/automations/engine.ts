import 'server-only'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb, type Tx } from '@/db/client'
import {
  automationEmails,
  automationEnrollments,
  automations,
  automationStepRuns,
  contacts,
  contracts,
  deals,
  emailMessages,
  entityTags,
  listSubscriptions,
  loyaltyLedger,
  mailingLists,
  orders,
  quotes,
  reminders,
  tasks,
  notifications,
  timelineEvents,
} from '@/db/schema'
import { currentConsentStatus } from '@/features/gdpr/consents'
import { getProgram } from '@/features/loyalty/program'
import { LEVEL_ORDER, levelFor, type LevelKey } from '@/features/loyalty/rules'
import { listRewards } from '@/features/loyalty/service'
import { addSubscriptions } from '@/features/mailing-lists/service'
import { applyMerge } from '@/features/email/merge'
import { membersOf, notify, pickRecipients } from '@/features/notifications/service'
import { addDays, romeDay, romeLocalToUtc, utcToRomeLocal } from '@/lib/rome-time'
import { evaluateCondition } from './conditions'
import { DATED_TRIGGERS, findStep, firstStep, flatten, nextStepAfter, resumeAfterDeleted, triggerSchema, type Step, type Trigger } from './schema'
import { takeSignals, type Signal } from './signals'

// The engine of the automations (design 2026-11-02 §6.5, plan of tappa 5 Task 4): who enters, and the steps one by one.
// Every step writes automation_step_runs in the same transaction as its effect: a step done is never done again.

export type AutomationRow = typeof automations.$inferSelect
type Via = 'list' | 'segment' | 'other'

const DAY_MS = 86_400_000
const STALE_CLAIM_MS = 10 * 60_000
const RETRY_AFTER_ERROR_MS = 15 * 60_000
const iso = (d: Date) => d.toISOString()
/** next_step_id of a person who has no steps left (null means "from the first step"). */
export const END_STEP = '$end'

// --- Rome time -------------------------------------------------------------------------------------------------

type Local = { y: number; mo: number; d: number; h: number; mi: number }
const parseLocal = (s: string): Local => {
  const [date, time] = s.split('T')
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  return { y, mo, d, h, mi }
}
const two = (n: number) => String(n).padStart(2, '0')
/** Normalizes overflowing days and hours (Date.UTC does the calendar) and reads the clock time as Rome time. */
const fromLocal = (l: Local): Date => {
  const u = new Date(Date.UTC(l.y, l.mo - 1, l.d, l.h, l.mi))
  return romeLocalToUtc(`${u.getUTCFullYear()}-${two(u.getUTCMonth() + 1)}-${two(u.getUTCDate())}T${two(u.getUTCHours())}:${two(u.getUTCMinutes())}`)
}
/** 1 = Monday … 7 = Sunday, of a Rome calendar day. */
const isoWeekday = (l: Local) => {
  const w = new Date(Date.UTC(l.y, l.mo - 1, l.d)).getUTCDay()
  return w === 0 ? 7 : w
}

export const romeYear = (now: Date) => parseLocal(utcToRomeLocal(now)).y

/** The last moment of the Rome day of `now`. */
export function romeDayEnd(now: Date): Date {
  const l = parseLocal(utcToRomeLocal(now))
  return new Date(fromLocal({ ...l, d: l.d + 1, h: 0, mi: 0 }).getTime() - 1000)
}

/** The end of the day an automation at a date is for (context.date, "YYYY-MM-DD"), or of today. */
function dayEndOf(context: Record<string, unknown>, now: Date): Date {
  const d = typeof context.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(context.date) ? context.date : null
  return romeDayEnd(d ? romeLocalToUtc(`${d}T12:00`) : now)
}

/** When a wait ends: days and hours on the Rome calendar (the clock time stays across summer time), then "until" a time and a weekday. */
export function waitUntil(now: Date, step: Extract<Step, { type: 'wait' }>): Date {
  const start = parseLocal(utcToRomeLocal(now))
  const baseAt = fromLocal({ ...start, d: start.d + (step.days ?? 0), h: start.h + (step.hours ?? 0) })
  if (!step.until) return baseAt
  const [h, mi] = step.until.split(':').map(Number)
  const b = parseLocal(utcToRomeLocal(baseAt))
  for (let add = 0; add <= 8; add++) {
    const at = fromLocal({ ...b, d: b.d + add, h, mi })
    if (at.getTime() < baseAt.getTime()) continue
    if (step.weekday && isoWeekday(parseLocal(utcToRomeLocal(at))) !== step.weekday) continue
    return at
  }
  return baseAt
}

// --- Entering --------------------------------------------------------------------------------------------------

export type EnrollResult = 'entered' | 'already' | 'not_allowed'

const sendsEmails = (steps: Step[]) => flatten(steps).some(s => s.type === 'email')

/**
 * Makes a person enter an automation. Respects the re-entry rule and "already inside"; who is in the trash, has no
 * email or (for automations that send emails) has no consent does not enter.
 */
export async function enroll(
  tx: Tx,
  a: Pick<AutomationRow, 'id' | 'accountId' | 'steps' | 'reentry' | 'reentryDays'>,
  contactId: string,
  opts: { via?: Via; listId?: string | null; context?: Record<string, unknown>; entryKey?: string; now: Date },
): Promise<EnrollResult> {
  const [c] = await tx
    .select({ email: contacts.email, deletedAt: contacts.deletedAt })
    .from(contacts)
    .where(and(eq(contacts.accountId, a.accountId), eq(contacts.id, contactId)))
  if (!c || c.deletedAt || !(c.email ?? '').trim()) return 'not_allowed'
  if (sendsEmails(a.steps as Step[]) && (await currentConsentStatus(tx, a.accountId, contactId, 'email_marketing')) !== 'granted') return 'not_allowed'

  const [inside] = await tx
    .select({ id: automationEnrollments.id })
    .from(automationEnrollments)
    .where(and(eq(automationEnrollments.automationId, a.id), eq(automationEnrollments.contactId, contactId), eq(automationEnrollments.status, 'active')))
    .limit(1)
  if (inside) return 'already'

  let entryKey: string
  if (a.reentry === 'never') entryKey = 'once'
  else if (a.reentry === 'yearly') entryKey = opts.entryKey ?? String(romeYear(opts.now))
  else {
    const [{ last }] = await tx
      .select({ last: sql<string | null>`max(${automationEnrollments.enteredAt})` })
      .from(automationEnrollments)
      .where(and(eq(automationEnrollments.automationId, a.id), eq(automationEnrollments.contactId, contactId)))
    if (last && opts.now.getTime() - new Date(last).getTime() < (a.reentryDays ?? 1) * DAY_MS) return 'already'
    entryKey = opts.entryKey ?? iso(opts.now)
  }

  const inserted = await tx
    .insert(automationEnrollments)
    .values({
      accountId: a.accountId,
      automationId: a.id,
      contactId,
      entryKey,
      via: opts.via ?? 'other',
      listId: opts.listId ?? null,
      context: opts.context ?? {},
      enteredAt: opts.now,
      wakeAt: opts.now,
    })
    .onConflictDoNothing()
    .returning({ id: automationEnrollments.id })
  return inserted.length > 0 ? 'entered' : 'already'
}

// --- Signals ---------------------------------------------------------------------------------------------------

/** The starts each kind of signal can feed. */
const SIGNAL_TRIGGERS: Record<string, Trigger['type'][]> = {
  tag_added: ['tag_added'],
  stage_changed: ['stage_changed'],
  list_joined: ['list_joined', 'audience'],
  order_completed: ['order_completed', 'level_up'],
  first_order: ['first_order'],
  points_changed: ['points_reached', 'reward_unlocked'],
  form_submitted: ['form_submitted'],
  clicked_campaign: ['clicked_campaign'],
}

type Candidate = { a: AutomationRow; trigger: Trigger }

/** Takes the new signals and makes the people enter the automations switched on with that start. */
export async function processSignals(now = new Date(), batch = 500): Promise<{ signals: number; entered: number }> {
  const signals = await takeSignals(batch, now)
  let entered = 0
  const byAccount = new Map<string, Signal[]>()
  for (const s of signals) byAccount.set(s.accountId, [...(byAccount.get(s.accountId) ?? []), s])
  for (const [accountId, list] of byAccount) {
    entered += await withMailDb(accountId, async tx => {
      const active = await tx
        .select()
        .from(automations)
        .where(
          and(
            eq(automations.accountId, accountId),
            eq(automations.status, 'active'),
            inArray(automations.kind, ['sequence', 'trigger']),
            sql`public.account_writable(${automations.accountId})`,
          ),
        )
      const candidates: Candidate[] = active.flatMap(a => {
        const t = triggerSchema.safeParse(a.trigger)
        return t.success ? [{ a, trigger: t.data }] : []
      })
      let n = 0
      for (const s of list) {
        if (!s.contactId) continue
        const kinds = SIGNAL_TRIGGERS[s.kind] ?? []
        for (const c of candidates.filter(c => kinds.includes(c.trigger.type))) {
          n += await enterFromSignal(tx, c, s, now)
        }
      }
      return n
    })
  }
  return { signals: signals.length, entered }
}

async function enterFromSignal(tx: Tx, { a, trigger: t }: Candidate, s: Signal, now: Date): Promise<number> {
  const go = async (opts: { via?: Via; listId?: string; context?: Record<string, unknown> } = {}) =>
    (await enroll(tx, a, s.contactId, { ...opts, now })) === 'entered' ? 1 : 0
  const d = s.data
  switch (t.type) {
    case 'tag_added':
      return d.tagId === t.tagId ? go() : 0
    case 'stage_changed':
      return !t.stage || d.to === t.stage ? go({ context: { stage: d.to } }) : 0
    case 'list_joined':
      return d.listId === t.listId ? go({ via: 'list', listId: t.listId }) : 0
    case 'audience':
      return typeof d.listId === 'string' && t.lists.includes(d.listId) ? go({ via: 'list', listId: d.listId }) : 0
    case 'first_order':
    case 'order_completed':
      return go({ context: { orderId: d.orderId } })
    case 'form_submitted':
      return !t.formId || d.formId === t.formId ? go({ context: { formId: d.formId } }) : 0
    case 'clicked_campaign':
      return !t.campaignId || d.campaignId === t.campaignId ? go({ context: { campaignId: d.campaignId } }) : 0
    case 'points_reached':
    case 'reward_unlocked': {
      const balance = await balanceAround(tx, a.accountId, s.contactId, String(d.ledgerId ?? ''))
      if (!balance) return 0
      if (t.type === 'points_reached') return balance.before < t.points && balance.after >= t.points ? go({ context: { points: balance.after } }) : 0
      const rewards = (await listRewards(tx, a.accountId, { activeOnly: true }))
        .filter(r => (!t.rewardId || r.id === t.rewardId) && balance.before < r.cost && balance.after >= r.cost)
        .sort((x, y) => y.cost - x.cost)
      // The best reward just unlocked; the re-entry rule keeps one entry for the same moment.
      const best = rewards[0]
      return best ? go({ context: { rewardId: best.id, rewardName: best.name, points: balance.after } }) : 0
    }
    case 'level_up': {
      const levels = await levelsAround(tx, a.accountId, s.contactId, String(d.orderId ?? ''))
      if (!levels || LEVEL_ORDER.indexOf(levels.after) <= LEVEL_ORDER.indexOf(levels.before)) return 0
      if (t.level && t.level !== levels.after) return 0
      return go({ context: { level: levels.after, orderId: d.orderId } })
    }
    default:
      return 0
  }
}

/** The points of the person just before and just after a movement of the ledger. */
async function balanceAround(tx: Tx, accountId: string, contactId: string, ledgerId: string): Promise<{ before: number; after: number } | null> {
  if (!ledgerId) return null
  const [m] = await tx
    .select({ delta: loyaltyLedger.delta })
    .from(loyaltyLedger)
    .where(and(eq(loyaltyLedger.accountId, accountId), eq(loyaltyLedger.id, ledgerId)))
  if (!m) return null
  const [{ total }] = await tx
    .select({ total: sql<number>`coalesce(sum(${loyaltyLedger.delta}), 0)::int` })
    .from(loyaltyLedger)
    .where(
      and(
        eq(loyaltyLedger.accountId, accountId),
        eq(loyaltyLedger.contactId, contactId), // compared in the database: a JS date loses the microseconds
        sql`${loyaltyLedger.createdAt} <= (select l.created_at from loyalty_ledger l where l.id = ${ledgerId})`,
      ),
    )
  return { before: total - m.delta, after: total }
}

/** The level of the person without and with an order (the orders of the last 12 months). */
async function levelsAround(tx: Tx, accountId: string, contactId: string, orderId: string): Promise<{ before: LevelKey; after: LevelKey } | null> {
  if (!orderId) return null
  const [o] = await tx
    .select({ paid: orders.paidCents })
    .from(orders)
    .where(and(eq(orders.accountId, accountId), eq(orders.id, orderId), eq(orders.status, 'completed')))
  if (!o) return null
  const [stats] = await tx
    .select({ n: sql<number>`count(*)::int`, spent: sql<number>`coalesce(sum(${orders.paidCents}), 0)::int` })
    .from(orders)
    .where(
      and(
        eq(orders.accountId, accountId),
        eq(orders.contactId, contactId),
        eq(orders.status, 'completed'),
        sql`${orders.orderedAt} >= now() - interval '12 months'`,
      ),
    )
  const program = await getProgram(tx, accountId)
  return { before: levelFor(program, stats.n - 1, stats.spent - o.paid), after: levelFor(program, stats.n, stats.spent) }
}

// --- Steps -----------------------------------------------------------------------------------------------------

export type AutomationRun = { advanced: number; emails: number; finished: number }

/**
 * Moves forward the people whose wait is over, of every account. Two workers never take the same enrollment;
 * an enrollment held for more than 10 minutes (a worker that stopped) can be taken again.
 */
export async function runAutomationsOnce(opts: { now?: Date; batch?: number } = {}): Promise<AutomationRun> {
  const now = opts.now ?? new Date()
  const claimed = (await adminDb.execute<{ id: string; account_id: string }>(sql`
    update automation_enrollments set claimed_at = ${iso(now)}::timestamptz
    where id in (
      select e.id from automation_enrollments e join automations a on a.id = e.automation_id
      where e.status = 'active' and e.wake_at <= ${iso(now)}::timestamptz and a.status in ('active', 'off')
        -- An account in read-only works like a pause: who is inside waits where they are.
        and public.account_writable(e.account_id)
        and (e.claimed_at is null or e.claimed_at < ${iso(new Date(now.getTime() - STALE_CLAIM_MS))}::timestamptz)
      order by e.wake_at
      limit ${opts.batch ?? 200}
      for update of e skip locked
    )
    returning id, account_id`)) as unknown as { id: string; account_id: string }[]

  const run: AutomationRun = { advanced: 0, emails: 0, finished: 0 }
  for (const row of claimed) {
    try {
      const r = await withMailDb(row.account_id, tx => advance(tx, row.id, now))
      run.advanced += r.advanced
      run.emails += r.emails
      run.finished += r.finished
    } catch (e) {
      console.error('[automazioni] passo non riuscito', row.id, e)
      // Nothing of the failed step was written: it is tried again later.
      await withMailDb(row.account_id, tx =>
        tx
          .update(automationEnrollments)
          .set({ claimedAt: null, wakeAt: new Date(now.getTime() + RETRY_AFTER_ERROR_MS) })
          .where(eq(automationEnrollments.id, row.id)),
      )
    }
  }
  return run
}

const MAX_STEPS_PER_TURN = 60

async function advance(tx: Tx, enrollmentId: string, now: Date): Promise<AutomationRun> {
  const run: AutomationRun = { advanced: 0, emails: 0, finished: 0 }
  const [e] = await tx.select().from(automationEnrollments).where(eq(automationEnrollments.id, enrollmentId)).for('update')
  if (!e || e.status !== 'active') return run
  const close = async (status: 'done' | 'exited', reason: string | null = null) => {
    await tx
      .update(automationEnrollments)
      .set({ status, exitReason: reason, finishedAt: now, claimedAt: null, nextStepId: null })
      .where(eq(automationEnrollments.id, e.id))
    run.finished++
    return run
  }

  const [a] = await tx.select().from(automations).where(eq(automations.id, e.automationId))
  if (!a || a.status === 'off') return close('exited', 'Automazione spenta')
  if (a.status !== 'active') {
    // Paused: the person stays where they are and leaves again at the restart.
    await tx.update(automationEnrollments).set({ claimedAt: null }).where(eq(automationEnrollments.id, e.id))
    return run
  }
  const [person] = await tx
    .select({ email: contacts.email, deletedAt: contacts.deletedAt, firstName: contacts.firstName })
    .from(contacts)
    .where(and(eq(contacts.accountId, e.accountId), eq(contacts.id, e.contactId)))
  if (!person || person.deletedAt) return close('exited', 'Contatto nel cestino')
  const salesExit = await salesExitReason(tx, a.trigger, e.context)
  if (salesExit) return close('exited', salesExit)

  const steps = a.steps as Step[]
  const trigger = triggerSchema.safeParse(a.trigger)
  const dated = trigger.success && DATED_TRIGGERS.includes(trigger.data.type)
  let next: string | null = e.nextStepId === END_STEP ? null : (e.nextStepId ?? firstStep(steps))

  for (let i = 0; i < MAX_STEPS_PER_TURN; i++) {
    if (next === null) return close('done')
    const step = findStep(steps, next)
    if (!step) return close('exited', 'Il passo dove aspettava non esiste più')

    const [already] = await tx
      .select({ outcome: automationStepRuns.outcome })
      .from(automationStepRuns)
      .where(and(eq(automationStepRuns.enrollmentId, e.id), eq(automationStepRuns.stepId, step.id)))
    if (already) {
      next =
        step.type === 'branch' && (already.outcome === 'yes' || already.outcome === 'no')
          ? nextStepAfter(steps, step.id, already.outcome)
          : nextStepAfter(steps, step.id)
      continue
    }

    let outcome = 'done'
    let after: string | null = nextStepAfter(steps, step.id)
    let wakeAt: Date | null = null
    switch (step.type) {
      case 'email': {
        const [m] = await tx
          .select({ subject: automationEmails.subject })
          .from(automationEmails)
          .where(and(eq(automationEmails.id, step.emailId), eq(automationEmails.automationId, a.id)))
        if (!m) {
          outcome = 'skipped: email non trovata'
          break
        }
        // One email per enrollment and step: after a restart the row already there stays the only one.
        const queued = await tx
          .insert(emailMessages)
          .values({
            accountId: e.accountId,
            kind: 'automation',
            automationId: a.id,
            enrollmentId: e.id,
            stepId: step.id,
            contactId: e.contactId,
            toEmail: person.email ?? '',
            subject: m.subject,
            body: { automationEmailId: step.emailId },
            via: e.via === 'other' ? null : e.via,
            queuedAt: now,
            notAfter: dated ? dayEndOf(e.context, now) : null,
          })
          .onConflictDoNothing()
          .returning({ id: emailMessages.id })
        outcome = 'sent'
        run.emails += queued.length
        break
      }
      case 'wait':
        wakeAt = waitUntil(now, step)
        break
      case 'branch': {
        const yes = await evaluateCondition(tx, { accountId: e.accountId, contactId: e.contactId, enrollmentId: e.id, context: e.context }, step.condition)
        outcome = yes ? 'yes' : 'no'
        after = nextStepAfter(steps, step.id, outcome as 'yes' | 'no')
        break
      }
      case 'tag':
        if (step.action === 'add')
          await tx.insert(entityTags).values({ accountId: e.accountId, tagId: step.tagId, entityType: 'contact', entityId: e.contactId }).onConflictDoNothing()
        else
          await tx
            .delete(entityTags)
            .where(
              and(
                eq(entityTags.accountId, e.accountId),
                eq(entityTags.tagId, step.tagId),
                eq(entityTags.entityType, 'contact'),
                eq(entityTags.entityId, e.contactId),
              ),
            )
        break
      case 'stage': {
        // The mail role does not write people: a function of the database moves the stage and writes the history.
        const [r] = (await tx.execute(
          sql`select public.stage_from_automation(${e.accountId}::uuid, ${e.contactId}::uuid, ${step.stage}) as changed`,
        )) as unknown as { changed: boolean }[]
        outcome = r?.changed ? 'done' : 'skipped: già in questa fase'
        break
      }
      case 'list':
        outcome = await listStep(tx, e.accountId, e.contactId, step, a.name)
        break
      case 'notify': {
        const recipients = pickRecipients(await membersOf(e.accountId), step.to)
        const n = await notify(tx, {
          accountId: e.accountId,
          recipients,
          title: `Automazione “${a.name}”`,
          body: applyMerge(step.message, { attivita: '', nome: person.firstName ?? undefined }),
          bodyWithoutPerson: applyMerge(step.message, { attivita: '' }),
          href: `/contatti/${e.contactId}`,
          contactId: e.contactId,
        })
        outcome = n > 0 ? `done: ${n}` : 'skipped: nessuno da avvisare'
        break
      }
      case 'reminder': {
        const assignee = await reminderAssignee(tx, e.accountId, step.assignTo, e.context)
        const dealId = typeof e.context.dealId === 'string' ? e.context.dealId : null
        await tx.insert(reminders).values({
          accountId: e.accountId,
          title: applyMerge(step.title, { attivita: '', nome: person.firstName ?? undefined }).slice(0, 200),
          dueOn: addDays(romeDay(now), step.inDays),
          assignedUserId: assignee,
          contactId: e.contactId,
          dealId,
          automationId: a.id,
        })
        outcome = assignee ? 'done' : 'done: senza assegnatario'
        break
      }
      case 'task': {
        const assignee = await reminderAssignee(tx, e.accountId, step.assignTo, e.context)
        const dealId = typeof e.context.dealId === 'string' ? e.context.dealId : null
        const title = applyMerge(step.title, { attivita: '', nome: person.firstName ?? undefined }).slice(0, 200)
        const [t] = await tx
          .insert(tasks)
          .values({
            accountId: e.accountId,
            title,
            dueOn: addDays(romeDay(now), step.inDays),
            priority: step.priority,
            assignedUserId: assignee,
            contactId: e.contactId,
            dealId,
            automationId: a.id,
          })
          .returning({ id: tasks.id })
        if (assignee)
          await tx.insert(notifications).values({
            accountId: e.accountId,
            userId: assignee,
            title: 'Ti è stata assegnata un’attività',
            body: `${title} (automazione “${a.name}”)`,
            href: `/attivita?apri=${t.id}`,
          })
        outcome = assignee ? 'done' : 'done: senza assegnatario'
        break
      }
      case 'end':
        after = null
        break
    }

    await tx.insert(automationStepRuns).values({ enrollmentId: e.id, stepId: step.id, accountId: e.accountId, outcome, doneAt: now })
    run.advanced++
    next = after
    if (wakeAt) {
      await tx
        .update(automationEnrollments)
        .set({ nextStepId: next ?? END_STEP, wakeAt, claimedAt: null })
        .where(eq(automationEnrollments.id, e.id))
      return run
    }
  }
  // Too many steps in one turn (it should not happen): the rest at the next turn.
  await tx
    .update(automationEnrollments)
    .set({ nextStepId: next ?? END_STEP, claimedAt: null })
    .where(eq(automationEnrollments.id, e.id))
  return run
}

/** "Subscribe to / take out of a list", with the rules of the lists: who unsubscribed does not come back. */
async function listStep(tx: Tx, accountId: string, contactId: string, step: Extract<Step, { type: 'list' }>, automationName: string): Promise<string> {
  if (step.action === 'subscribe') {
    const r = await addSubscriptions(tx, accountId, step.listId, [contactId], 'automation', null)
    if (r.added > 0) return 'done'
    if (r.skippedUnsubscribed > 0) return 'skipped: si era disiscritto'
    if (r.skippedNoConsent > 0) return 'skipped: senza consenso'
    return r.already > 0 ? 'done: già iscritto' : 'skipped: lista non trovata'
  }
  const rows = await tx
    .update(listSubscriptions)
    .set({ status: 'unsubscribed', unsubscribedAt: new Date(), confirmTokenHash: null })
    .where(
      and(
        eq(listSubscriptions.accountId, accountId),
        eq(listSubscriptions.listId, step.listId),
        eq(listSubscriptions.contactId, contactId),
        sql`${listSubscriptions.status} <> 'unsubscribed'`,
      ),
    )
    .returning({ listId: listSubscriptions.listId })
  if (rows.length === 0) return 'skipped: non era nella lista'
  const [list] = await tx.select({ name: mailingLists.name }).from(mailingLists).where(eq(mailingLists.id, step.listId))
  await tx.insert(timelineEvents).values({
    accountId,
    entityType: 'contact',
    entityId: contactId,
    kind: 'list_unsubscribed',
    data: { listId: step.listId, listName: list?.name, source: `Automazione “${automationName}”` },
  })
  return 'done'
}

/**
 * After the steps of an active automation change: who waits on a step that no longer exists goes to the first
 * following step that still exists (design §6.5). Returns how many were moved.
 */
export async function relocateEnrollments(tx: Tx, automationId: string, oldSteps: Step[], newSteps: Step[]): Promise<number> {
  const exists = new Set(flatten(newSteps).map(s => s.id))
  const waiting = await tx
    .select({ id: automationEnrollments.id, nextStepId: automationEnrollments.nextStepId })
    .from(automationEnrollments)
    .where(and(eq(automationEnrollments.automationId, automationId), eq(automationEnrollments.status, 'active')))
  let moved = 0
  for (const w of waiting) {
    if (!w.nextStepId || w.nextStepId === END_STEP || exists.has(w.nextStepId)) continue
    await tx
      .update(automationEnrollments)
      .set({ nextStepId: resumeAfterDeleted(oldSteps, newSteps, w.nextStepId) ?? END_STEP })
      .where(eq(automationEnrollments.id, w.id))
    moved++
  }
  return moved
}

/**
 * The sales starts stop when what made the person enter is over: a quote that got an answer (or was cancelled,
 * replaced, deleted), a deal that moved to another stage or was deleted. Null when the person goes on.
 */
async function salesExitReason(tx: Tx, trigger: unknown, context: Record<string, unknown>): Promise<string | null> {
  const t = triggerSchema.safeParse(trigger)
  if (!t.success) return null
  if (t.data.type === 'quote_no_reply' && typeof context.quoteId === 'string') {
    const [q] = await tx.select({ status: quotes.status, deletedAt: quotes.deletedAt }).from(quotes).where(eq(quotes.id, context.quoteId))
    if (!q || q.deletedAt) return 'Il preventivo non c’è più'
    if (q.status !== 'sent' && q.status !== 'expired') return 'Il preventivo ha avuto una risposta'
  }
  if (t.data.type === 'deal_stuck' && typeof context.dealId === 'string') {
    const [d] = await tx.select({ stageId: deals.stageId, deletedAt: deals.deletedAt }).from(deals).where(eq(deals.id, context.dealId))
    if (!d || d.deletedAt) return 'La trattativa non c’è più'
    if (d.stageId !== context.stageId) return 'La trattativa si è mossa'
  }
  if (t.data.type === 'contract_ending' && typeof context.contractId === 'string') {
    const [k] = await tx.select({ status: contracts.status, endsOn: contracts.endsOn }).from(contracts).where(eq(contracts.id, context.contractId))
    if (!k) return 'Il contratto non c’è più'
    if (k.status !== 'active') return 'Il contratto non è più attivo'
    if (k.endsOn !== context.endsOn) return 'Il contratto è stato rinnovato'
  }
  return null
}

/** Who a reminder of an automation is for: the owner of the deal (else of the account), the owner, or a colleague still in. */
async function reminderAssignee(tx: Tx, accountId: string, to: string, context: Record<string, unknown>): Promise<string | null> {
  const members = await membersOf(accountId)
  const owner = members.find(m => m.role.owner)?.userId ?? null
  if (to === 'owner') return owner
  if (to === 'deal_owner') {
    if (typeof context.dealId !== 'string') return owner
    const [d] = await tx.select({ ownerUserId: deals.ownerUserId }).from(deals).where(eq(deals.id, context.dealId))
    return d?.ownerUserId && members.some(m => m.userId === d.ownerUserId) ? d.ownerUserId : owner
  }
  return members.some(m => m.userId === to) ? to : owner
}
