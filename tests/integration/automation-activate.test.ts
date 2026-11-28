import { beforeEach, describe, expect, test } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb, withUserDb } from '@/db/client'
import { auditLog, automationEnrollments, automations, consents, contacts, emailSuppressions } from '@/db/schema'
import { activateFor, activationSummaryFor, emailsPerPerson, pauseFor, resumeFor, turnOffFor } from '@/features/automations/activate'
import { enroll } from '@/features/automations/engine'
import { createAutomationFor, saveAutomationFor } from '@/features/automations/service'
import type { Step } from '@/features/automations/schema'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx
let helper: ServiceCtx
let accountId: string
/** 3 December 2026, 9:00 in Rome. */
const NOW = new Date('2026-12-03T08:00:00Z')

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  const h = await createTestUser()
  await memberWithRole(accountId, h.userId, 'collaboratore')
  helper = { userId: h.userId, accountId, role: grantFor('collaboratore') }
})

async function person(firstName: string, birthDate: string | null, consent: boolean) {
  const [c] = await adminDb
    .insert(contacts)
    .values({ accountId, firstName, email: `${firstName.toLowerCase()}@example.com`, birthDate })
    .returning()
  if (consent)
    await adminDb.insert(consents).values({ accountId, contactId: c.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
  return c.id
}

async function birthday() {
  const r = await createAutomationFor(owner, { templateKey: 'compleanno' })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}
const row = async (id: string) => (await adminDb.select().from(automations).where(eq(automations.id, id)))[0]

describe('the summary before switching on', () => {
  test('the birthday counts who has it today and says who is left out and why; nobody enters for it', async () => {
    const id = await birthday()
    await person('Anna', '1990-12-03', true)
    await person('Bruno', '1985-12-03', false)
    await person('Carla', '1980-12-04', true)
    await person('Dario', '1979-12-03', true)
    await adminDb.insert(emailSuppressions).values({ email: 'dario@example.com', reason: 'hard_bounce' })
    const s = await activationSummaryFor(owner, id, NOW)
    if (!s.ok) throw new Error(s.error)
    expect(s.data).toMatchObject({ today: 1, excluded: { noConsent: 1, blocked: 1, already: 0 }, overAdvice: 0, weeklyAdvice: 3, errors: [], activeCount: 0 })
    // Three dates on the cards, one email each: about one email every four months.
    expect(s.data.monthlyEmails).toBe(0)
    expect(await adminDb.select().from(automationEnrollments)).toEqual([])
  })

  test('a start on an event: "from now on"; problems still to fix are listed', async () => {
    const r = await createAutomationFor(owner, { blank: 'trigger' })
    if (!r.ok) throw new Error(r.error)
    await adminDb
      .update(automations)
      .set({ trigger: { type: 'first_order' } })
      .where(eq(automations.id, r.data.id))
    const s = await activationSummaryFor(owner, r.data.id, NOW)
    expect(s.ok && s.data).toMatchObject({ today: null, errors: ['Aggiungi almeno un passo'] })
  })

  test('emails a person can get: the longer side of each branch', () => {
    const steps: Step[] = [
      { id: 'a', type: 'email', emailId: 'x' },
      { id: 'b', type: 'branch', condition: { match: 'all', conditions: [] }, yes: [{ id: 'c', type: 'email', emailId: 'x' }], no: [] },
    ]
    expect(emailsPerPerson(steps)).toBe(2)
  })
})

describe('switching on', () => {
  test('only the schema of the summary: a change after it is refused; then on, with a line in the register', async () => {
    const id = await birthday()
    const s = await activationSummaryFor(owner, id, NOW)
    if (!s.ok) throw new Error(s.error)
    const a = await row(id)
    await saveAutomationFor(owner, id, { trigger: a.trigger, steps: a.steps, reentry: 'never', reentryDays: null })
    expect(await activateFor(owner, id, s.data.token, NOW)).toMatchObject({ ok: false, error: 'L’automazione è cambiata dopo il riepilogo: rivedilo' })
    expect(await activateFor(owner, id, 'falso.token', NOW)).toMatchObject({ ok: false, code: 'invalid' })

    const again = await activationSummaryFor(owner, id, NOW)
    if (!again.ok) throw new Error(again.error)
    expect(await activateFor(owner, id, again.data.token, new Date(NOW.getTime() + 31 * 60_000))).toMatchObject({ ok: false, code: 'invalid' })
    expect(await activateFor(owner, id, again.data.token, NOW)).toMatchObject({ ok: true })
    expect(await row(id)).toMatchObject({ status: 'active', activatedAt: NOW, activatedBy: owner.userId })
    const [log] = await adminDb.select().from(auditLog).where(eq(auditLog.entityId, id))
    expect(log).toMatchObject({ action: 'automation_activated', actorUserId: owner.userId })
    expect(await activateFor(owner, id, again.data.token, NOW)).toMatchObject({ ok: false, code: 'conflict' })
  })

  test('the 21st automation on is refused with a clear message', async () => {
    const base = await row(await birthday())
    await adminDb
      .insert(automations)
      .values(
        Array.from({ length: 20 }, (_, i) => ({
          accountId,
          name: `Accesa ${i}`,
          kind: 'trigger' as const,
          status: 'active' as const,
          trigger: base.trigger,
          steps: base.steps,
        })),
      )
    const s = await activationSummaryFor(owner, base.id, NOW)
    if (!s.ok) throw new Error(s.error)
    expect(s.data.activeCount).toBe(20)
    expect(await activateFor(owner, base.id, s.data.token, NOW)).toMatchObject({
      ok: false,
      code: 'conflict',
      error: 'Puoi avere al massimo 20 automazioni accese: spegnine una prima di accendere questa',
    })
  })

  test('who can only edit does not switch on, pause or switch off, not even in the database', async () => {
    const id = await birthday()
    expect(await activationSummaryFor(helper, id, NOW)).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await activateFor(helper, id, 'x', NOW)).toMatchObject({ ok: false, code: 'forbidden' })
    await expect(withUserDb(helper.userId, tx => tx.update(automations).set({ status: 'active' }).where(eq(automations.id, id)))).rejects.toThrow()
    await adminDb.update(automations).set({ status: 'active' }).where(eq(automations.id, id))
    expect(await pauseFor(helper, id)).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await turnOffFor(helper, id)).toMatchObject({ ok: false, code: 'forbidden' })
  })
})

describe('pause and switch off', () => {
  test('pause keeps who is inside; resume starts the segments again from now; off makes everyone go out', async () => {
    const id = await birthday()
    await adminDb.update(automations).set({ status: 'active', activatedAt: NOW }).where(eq(automations.id, id))
    const anna = await person('Anna', '1990-12-03', true)
    expect(await withMailDb(accountId, async tx => enroll(tx, await row(id), anna, { now: NOW }))).toBe('entered')

    expect(await pauseFor(owner, id, NOW)).toMatchObject({ ok: true })
    expect(await pauseFor(owner, id, NOW)).toMatchObject({ ok: false, code: 'conflict' })
    const inside = () => adminDb.select().from(automationEnrollments).where(eq(automationEnrollments.automationId, id))
    expect((await inside())[0].status).toBe('active')

    const later = new Date(NOW.getTime() + 86_400_000)
    expect(await resumeFor(owner, id, later)).toMatchObject({ ok: true })
    expect(await row(id)).toMatchObject({ status: 'active', activatedAt: later })

    expect(await turnOffFor(owner, id, later)).toMatchObject({ ok: true, data: { exited: 1 } })
    expect((await inside())[0]).toMatchObject({ status: 'exited', exitReason: 'Automazione spenta' })
    expect(await row(id)).toMatchObject({ status: 'off' })
    const actions = await adminDb
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(and(eq(auditLog.entityId, id)))
    expect(actions.map(a => a.action).sort()).toEqual(['automation_off', 'automation_paused', 'automation_resumed'])
  })
})
