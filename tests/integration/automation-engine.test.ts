import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb, withUserDb } from '@/db/client'
import {
  automationEmails,
  automationEnrollments,
  automations,
  automationStepRuns,
  consents,
  contacts,
  emailMessages,
  entityTags,
  listSubscriptions,
  mailingLists,
  notifications,
} from '@/db/schema'
import { enroll, processSignals, relocateEnrollments, runAutomationsOnce, waitUntil } from '@/features/automations/engine'
import type { Step } from '@/features/automations/schema'
import { runQueueOnce } from '@/features/email/queue'
import { memoryTransport } from '@/features/email/transport'
import { adjustPointsFor, createRewardFor, enrollTx, pointsBalance } from '@/features/loyalty/service'
import { grantFor } from '@/features/members/permissions'
import { createTagFor } from '@/features/tags/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

const DAY = 86_400_000
const T0 = new Date('2026-12-01T09:00:00Z') // 10:00 in Rome
const at = (days: number) => new Date(T0.getTime() + days * DAY)

let a: ServiceCtx
let b: ServiceCtx
let listId: string

beforeEach(async () => {
  await resetDb()
  const ua = await createTestUser()
  const ub = await createTestUser()
  a = { userId: ua.userId, accountId: (await createTestAccount(ua.userId, 'Pizzeria Da Lucia')).accountId, role: grantFor('titolare') }
  b = { userId: ub.userId, accountId: (await createTestAccount(ub.userId, 'Bar Centrale')).accountId, role: grantFor('titolare') }
  const [l] = await adminDb.insert(mailingLists).values({ accountId: a.accountId, name: 'Newsletter' }).returning()
  listId = l.id
})

/** A person with consent to promotional emails. */
async function person(name: string, email: string, accountId = a.accountId) {
  const [c] = await adminDb.insert(contacts).values({ accountId, firstName: name, email }).returning({ id: contacts.id })
  await adminDb.insert(consents).values({ accountId, contactId: c.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
  return c.id
}

/** An automation switched on, with its emails (keys e1, e2… in the steps become the real ids). */
async function automation(opts: {
  steps: Step[]
  trigger: Record<string, unknown>
  emails?: Record<string, { subject: string; heading: string }>
  reentry?: 'never' | 'yearly' | 'every'
  reentryDays?: number
  accountId?: string
  kind?: 'sequence' | 'trigger'
}) {
  const accountId = opts.accountId ?? a.accountId
  const [auto] = await adminDb
    .insert(automations)
    .values({
      accountId,
      name: 'Benvenuto',
      kind: opts.kind ?? 'trigger',
      status: 'active',
      trigger: opts.trigger,
      reentry: opts.reentry ?? 'never',
      reentryDays: opts.reentryDays ?? null,
    })
    .returning()
  const ids: Record<string, string> = {}
  for (const [key, e] of Object.entries(opts.emails ?? {})) {
    const [row] = await adminDb
      .insert(automationEmails)
      .values({ accountId, automationId: auto.id, name: key, subject: e.subject, blocks: [{ id: 'h', type: 'heading', text: e.heading, align: 'left' }] })
      .returning()
    ids[key] = row.id
  }
  const fix = (steps: Step[]): Step[] =>
    steps.map(s => (s.type === 'email' ? { ...s, emailId: ids[s.emailId] ?? s.emailId } : s.type === 'branch' ? { ...s, yes: fix(s.yes), no: fix(s.no) } : s))
  const steps = fix(opts.steps)
  await adminDb.update(automations).set({ steps }).where(eq(automations.id, auto.id))
  return { ...auto, steps, emailIds: ids }
}

const WELCOME: Step[] = [
  { id: 'mail1', type: 'email', emailId: 'e1' },
  { id: 'wait1', type: 'wait', days: 3 },
  { id: 'mail2', type: 'email', emailId: 'e2' },
  { id: 'wait2', type: 'wait', days: 7 },
  { id: 'mail3', type: 'email', emailId: 'e3' },
]
const WELCOME_EMAILS = {
  e1: { subject: 'Benvenuto {{nome}}', heading: 'Ciao {{nome}}' },
  e2: { subject: 'Un consiglio', heading: 'Lo sapevi?' },
  e3: { subject: 'Un regalo', heading: 'Per te' },
}

async function subscribe(contactId: string) {
  await adminDb
    .insert(listSubscriptions)
    .values({ accountId: a.accountId, listId, contactId, status: 'subscribed', source: 'manual', subscribedAt: new Date() })
}

const automationEmailsOf = (contactId: string) =>
  adminDb
    .select()
    .from(emailMessages)
    .where(and(eq(emailMessages.contactId, contactId), eq(emailMessages.kind, 'automation')))
    .orderBy(emailMessages.queuedAt)
const enrollmentsOf = (automationId: string) => adminDb.select().from(automationEnrollments).where(eq(automationEnrollments.automationId, automationId))

describe('the welcome sequence', () => {
  test('first email at once, the second after 3 days, the third after 10, then done', async () => {
    const auto = await automation({ kind: 'sequence', trigger: { type: 'list_joined', listId }, steps: WELCOME, emails: WELCOME_EMAILS })
    const anna = await person('Anna', 'anna@example.com')
    await subscribe(anna)
    expect(await processSignals(T0)).toMatchObject({ entered: 1 })
    const transport = memoryTransport()

    await runAutomationsOnce({ now: T0 })
    await runQueueOnce({ transport, now: T0 })
    expect(transport.sent.map(m => m.subject)).toEqual(['Benvenuto Anna'])

    expect(await runAutomationsOnce({ now: at(2.9) })).toEqual({ advanced: 0, emails: 0, finished: 0 })
    await runAutomationsOnce({ now: at(3) })
    await runQueueOnce({ transport, now: at(3) })
    expect(transport.sent.map(m => m.subject)).toEqual(['Benvenuto Anna', 'Un consiglio'])

    await runAutomationsOnce({ now: at(10) })
    await runQueueOnce({ transport, now: at(10) })
    expect(transport.sent.map(m => m.subject)).toEqual(['Benvenuto Anna', 'Un consiglio', 'Un regalo'])
    const [en] = await enrollmentsOf(auto.id)
    expect(en).toMatchObject({ status: 'done', via: 'list', listId })

    // In the history of the person, with the name of the automation.
    const history = await adminDb.select().from(automationStepRuns).where(eq(automationStepRuns.enrollmentId, en.id))
    expect(history.map(h => h.stepId).sort()).toEqual(['mail1', 'mail2', 'mail3', 'wait1', 'wait2'])
  })

  test('a restart between the email and its step record does not queue the email again', async () => {
    const auto = await automation({ kind: 'sequence', trigger: { type: 'list_joined', listId }, steps: WELCOME, emails: WELCOME_EMAILS })
    const anna = await person('Anna', 'anna@example.com')
    await subscribe(anna)
    await processSignals(T0)
    await runAutomationsOnce({ now: T0 })
    const [en] = await enrollmentsOf(auto.id)
    // The email of step 2 was queued, then the worker stopped before writing the step.
    await adminDb.insert(emailMessages).values({
      accountId: a.accountId,
      kind: 'automation',
      automationId: auto.id,
      enrollmentId: en.id,
      stepId: 'mail2',
      contactId: anna,
      toEmail: 'anna@example.com',
      subject: 'Un consiglio',
      body: { automationEmailId: auto.emailIds.e2 },
    })
    const r = await runAutomationsOnce({ now: at(3) })
    expect(r.emails).toBe(0)
    expect((await automationEmailsOf(anna)).map(m => m.stepId).sort()).toEqual(['mail1', 'mail2'])
    const [after] = await enrollmentsOf(auto.id)
    expect(after.nextStepId).toBe('mail3')
  })

  test('two workers at the same time queue one email per step', async () => {
    await automation({ kind: 'sequence', trigger: { type: 'list_joined', listId }, steps: WELCOME, emails: WELCOME_EMAILS })
    const people = [await person('Anna', 'anna@example.com'), await person('Bruno', 'bruno@example.com'), await person('Carla', 'carla@example.com')]
    for (const p of people) await subscribe(p)
    await processSignals(T0)
    await Promise.all([runAutomationsOnce({ now: T0 }), runAutomationsOnce({ now: T0 }), runAutomationsOnce({ now: T0 })])
    for (const p of people) expect(await automationEmailsOf(p)).toHaveLength(1)
  })
})

describe('steps', () => {
  test('"if they clicked the previous email" sends who clicked to "yes" and the others to "no"', async () => {
    const [tag] = await adminDb
      .insert((await import('@/db/schema')).tags)
      .values({ accountId: a.accountId, name: 'Interessati', color: 'blue' })
      .returning()
    await automation({
      trigger: { type: 'tag_added', tagId: tag.id },
      emails: { e1: { subject: 'Novità', heading: 'Ciao' }, e2: { subject: 'Ti è sfuggita?', heading: 'Ciao' } },
      steps: [
        { id: 'mail1', type: 'email', emailId: 'e1' },
        { id: 'wait1', type: 'wait', days: 1 },
        {
          id: 'if1',
          type: 'branch',
          condition: { match: 'all', conditions: [{ field: 'email.clicked_previous', op: 'eq', value: true }] },
          yes: [{ id: 'tag1', type: 'tag', action: 'remove', tagId: tag.id }],
          no: [{ id: 'mail2', type: 'email', emailId: 'e2' }],
        },
      ],
    })
    const anna = await person('Anna', 'anna@example.com')
    const bruno = await person('Bruno', 'bruno@example.com')
    for (const p of [anna, bruno]) await adminDb.insert(entityTags).values({ accountId: a.accountId, tagId: tag.id, entityType: 'contact', entityId: p })
    await processSignals(T0)
    await runAutomationsOnce({ now: T0 })
    const [annaMail] = await automationEmailsOf(anna)
    await adminDb
      .update(emailMessages)
      .set({ status: 'sent', firstClickAt: at(0.5), clicks: 1 })
      .where(eq(emailMessages.id, annaMail.id))
    await runAutomationsOnce({ now: at(1) })

    expect((await automationEmailsOf(anna)).map(m => m.stepId)).toEqual(['mail1'])
    expect(await adminDb.select().from(entityTags).where(eq(entityTags.entityId, anna))).toEqual([])
    expect((await automationEmailsOf(bruno)).map(m => m.stepId)).toEqual(['mail1', 'mail2'])
    expect(await adminDb.select().from(entityTags).where(eq(entityTags.entityId, bruno))).toHaveLength(1)
  })

  test('"tell a colleague" leaves a notice in the CRM and a service email to the owner', async () => {
    const auto = await automation({
      trigger: { type: 'first_order' },
      steps: [{ id: 'n1', type: 'notify', to: { role: 'owner' }, message: 'Chiama {{nome|questo cliente}}' }],
    })
    const anna = await person('Anna', 'anna@example.com')
    expect(await withMailDb(a.accountId, tx => enroll(tx, auto, anna, { now: T0 }))).toBe('entered')
    await runAutomationsOnce({ now: T0 })
    const [n] = await adminDb.select().from(notifications)
    expect(n).toMatchObject({ userId: a.userId, title: 'Automazione “Benvenuto”', body: 'Chiama Anna', href: `/contatti/${anna}`, contactId: anna })
    const service = await adminDb.select().from(emailMessages).where(eq(emailMessages.kind, 'system'))
    expect(service).toHaveLength(1)
  })

  test('a wait "until Monday at 10:00" counts in Rome time', () => {
    // Tuesday 1 December 2026, 10:00 in Rome → Monday 7 December, 10:00 in Rome (9:00 UTC).
    expect(waitUntil(T0, { id: 'w', type: 'wait', until: '10:00', weekday: 1 }).toISOString()).toBe('2026-12-07T09:00:00.000Z')
    // Across the change to summer time the clock time stays.
    expect(waitUntil(new Date('2026-03-27T09:00:00Z'), { id: 'w', type: 'wait', days: 3 }).toISOString()).toBe('2026-03-30T08:00:00.000Z')
  })
})

describe('re-entry', () => {
  test('"never": who leaves the list and joins again does not enter again', async () => {
    const auto = await automation({
      kind: 'sequence',
      trigger: { type: 'list_joined', listId },
      steps: [{ id: 'mail1', type: 'email', emailId: 'e1' }],
      emails: { e1: WELCOME_EMAILS.e1 },
    })
    const anna = await person('Anna', 'anna@example.com')
    await subscribe(anna)
    await processSignals(T0)
    await runAutomationsOnce({ now: T0 })
    await adminDb.update(listSubscriptions).set({ status: 'unsubscribed' }).where(eq(listSubscriptions.contactId, anna))
    await adminDb.update(listSubscriptions).set({ status: 'subscribed' }).where(eq(listSubscriptions.contactId, anna))
    expect(await processSignals(at(1))).toMatchObject({ signals: 1, entered: 0 })
    expect(await enrollmentsOf(auto.id)).toHaveLength(1)
  })

  test('"every time, at most every 30 days"', async () => {
    const auto = await automation({ trigger: { type: 'first_order' }, steps: [{ id: 'end', type: 'end' }], reentry: 'every', reentryDays: 30 })
    const anna = await person('Anna', 'anna@example.com')
    const go = (now: Date) => withMailDb(a.accountId, tx => enroll(tx, auto, anna, { now }))
    expect(await go(T0)).toBe('entered')
    await runAutomationsOnce({ now: T0 })
    expect(await go(at(10))).toBe('already')
    expect(await go(at(31))).toBe('entered')
  })

  test('who is in the trash, has no email or no consent does not enter', async () => {
    const auto = await automation({
      trigger: { type: 'first_order' },
      steps: [{ id: 'mail1', type: 'email', emailId: 'e1' }],
      emails: { e1: WELCOME_EMAILS.e1 },
    })
    const [noConsent] = await adminDb.insert(contacts).values({ accountId: a.accountId, firstName: 'Dario', email: 'dario@example.com' }).returning()
    const trashed = await person('Elio', 'elio@example.com')
    await adminDb.update(contacts).set({ deletedAt: new Date() }).where(eq(contacts.id, trashed))
    for (const id of [noConsent.id, trashed]) expect(await withMailDb(a.accountId, tx => enroll(tx, auto, id, { now: T0 }))).toBe('not_allowed')
  })
})

describe('changes while people are inside', () => {
  test('paused, nobody moves; at the restart they go on from where they were', async () => {
    const auto = await automation({ kind: 'sequence', trigger: { type: 'list_joined', listId }, steps: WELCOME, emails: WELCOME_EMAILS })
    const anna = await person('Anna', 'anna@example.com')
    await subscribe(anna)
    await processSignals(T0)
    await runAutomationsOnce({ now: T0 })
    await adminDb.update(automations).set({ status: 'paused' }).where(eq(automations.id, auto.id))
    expect(await runAutomationsOnce({ now: at(5) })).toEqual({ advanced: 0, emails: 0, finished: 0 })
    expect(await automationEmailsOf(anna)).toHaveLength(1)
    await adminDb.update(automations).set({ status: 'active' }).where(eq(automations.id, auto.id))
    await runAutomationsOnce({ now: at(6) })
    expect((await automationEmailsOf(anna)).map(m => m.stepId)).toEqual(['mail1', 'mail2'])
  })

  test('switched off, the people inside leave', async () => {
    const auto = await automation({ kind: 'sequence', trigger: { type: 'list_joined', listId }, steps: WELCOME, emails: WELCOME_EMAILS })
    const anna = await person('Anna', 'anna@example.com')
    await subscribe(anna)
    await processSignals(T0)
    await runAutomationsOnce({ now: T0 })
    await adminDb.update(automations).set({ status: 'off' }).where(eq(automations.id, auto.id))
    await runAutomationsOnce({ now: at(3) })
    expect((await enrollmentsOf(auto.id))[0]).toMatchObject({ status: 'exited', exitReason: 'Automazione spenta' })
  })

  test('a step deleted: who waited on it goes to the next one', async () => {
    const auto = await automation({ kind: 'sequence', trigger: { type: 'list_joined', listId }, steps: WELCOME, emails: WELCOME_EMAILS })
    const anna = await person('Anna', 'anna@example.com')
    await subscribe(anna)
    await processSignals(T0)
    await runAutomationsOnce({ now: T0 })
    const newSteps = auto.steps.filter(s => s.id !== 'mail2')
    await withMailDb(a.accountId, async tx => {
      await tx.update(automations).set({ steps: newSteps }).where(eq(automations.id, auto.id))
      expect(await relocateEnrollments(tx, auto.id, auto.steps, newSteps)).toBe(1)
    })
    await runAutomationsOnce({ now: at(3) })
    await runAutomationsOnce({ now: at(10) })
    expect((await automationEmailsOf(anna)).map(m => m.stepId)).toEqual(['mail1', 'mail3'])
  })

  test('consent withdrawn after the first email: the second is skipped, "without consent"', async () => {
    await automation({ kind: 'sequence', trigger: { type: 'list_joined', listId }, steps: WELCOME, emails: WELCOME_EMAILS })
    const anna = await person('Anna', 'anna@example.com')
    await subscribe(anna)
    await processSignals(T0)
    const transport = memoryTransport()
    await runAutomationsOnce({ now: T0 })
    await runQueueOnce({ transport, now: T0 })
    await adminDb
      .insert(consents)
      .values({ accountId: a.accountId, contactId: anna, purpose: 'email_marketing', status: 'revoked', source: 'x', noticeText: 'x' })
    await runAutomationsOnce({ now: at(3) })
    await runQueueOnce({ transport, now: at(3) })
    expect(transport.sent).toHaveLength(1)
    const [, second] = await automationEmailsOf(anna)
    expect(second).toMatchObject({ status: 'skipped', skipReason: 'Senza consenso alle email promozionali' })
  })
})

describe('starts from loyalty', () => {
  test('points given at the desk unlock a reward: the person enters with it and the email shows that reward', async () => {
    const anna = await person('Anna', 'anna@example.com')
    await withUserDb(a.userId, tx => enrollTx(tx, a, anna, 'cassa'))
    const start = await withUserDb(a.userId, tx => pointsBalance(tx, a.accountId, anna))
    const coffee = await createRewardFor(a, { name: 'Caffè omaggio', cost: start + 30 })
    await createRewardFor(a, { name: 'Pizza', cost: start + 500 })
    if (!coffee.ok) throw new Error('reward')
    const auto = await automation({
      trigger: { type: 'reward_unlocked', rewardId: null },
      reentry: 'every',
      reentryDays: 1,
      steps: [{ id: 'mail1', type: 'email', emailId: 'e1' }],
      emails: { e1: { subject: 'Hai sbloccato un premio', heading: 'Puoi ritirare: {{premio}}' } },
    })
    await processSignals(T0) // what came before the automation
    await adjustPointsFor(a, anna, 50, 'Cassa')
    expect(await processSignals(T0)).toMatchObject({ entered: 1 })
    const [en] = await enrollmentsOf(auto.id)
    expect(en.context).toMatchObject({ rewardId: coffee.data.id, rewardName: 'Caffè omaggio' })
    const transport = memoryTransport()
    await runAutomationsOnce({ now: T0 })
    await runQueueOnce({ transport, now: T0 })
    expect(transport.sent[0].html).toContain('Puoi ritirare: Caffè omaggio')
  })
})

test('a signal of one account makes nobody of another account enter', async () => {
  const tagA = await createTagFor(a, { name: 'VIP', color: 'red' })
  const tagB = await createTagFor(b, { name: 'VIP', color: 'red' })
  if (!tagA.ok || !tagB.ok) throw new Error('tag')
  const autoA = await automation({ trigger: { type: 'tag_added', tagId: tagA.data.id }, steps: [{ id: 'end', type: 'end' }] })
  const autoB = await automation({ accountId: b.accountId, trigger: { type: 'tag_added', tagId: tagA.data.id }, steps: [{ id: 'end', type: 'end' }] })
  const anna = await person('Anna', 'anna@example.com')
  await person('Anna', 'anna@example.com', b.accountId)
  await adminDb.insert(entityTags).values({ accountId: a.accountId, tagId: tagA.data.id, entityType: 'contact', entityId: anna })
  await processSignals(T0)
  expect(await enrollmentsOf(autoA.id)).toHaveLength(1)
  expect(await enrollmentsOf(autoB.id)).toHaveLength(0)
})
