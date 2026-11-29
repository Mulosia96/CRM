import { beforeEach, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { accounts, automationEnrollments, automations, contacts, deals, quotes, reminders, salesStages } from '@/db/schema'
import { runDaily } from '@/features/automations/daily'
import { runAutomationsOnce } from '@/features/automations/engine'
import { validateAutomation, type ValidationCtx } from '@/features/automations/schema'
import { AUTOMATION_TEMPLATES, templatesForModules } from '@/features/automations/templates'
import { grantFor } from '@/features/members/permissions'
import { createDealFor, moveDealFor } from '@/features/sales/deals'
import { answerQuoteFor, createQuoteFor, markQuoteGivenFor, saveQuoteFor } from '@/features/sales/quotes'
import { listReminders } from '@/features/sales/reminders'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Plan tappa 7, Task 10: the sales starts and the step "Crea un promemoria".

let accountId: string
let owner: ServiceCtx
let staff: ServiceCtx
let anna: string
let dealId: string
const allOn = { loyalty: false, orders: false, sales: true, campaigns: true, events: false }
/** 10:00 in Rome (winter time). */
const romeMorning = (day: string) => new Date(`${day}T09:00:00Z`)

beforeEach(async () => {
  await resetDb()
  const o = (await createTestUser()).userId
  accountId = (await createTestAccount(o)).accountId
  await adminDb.update(accounts).set({ modules: allOn }).where(eq(accounts.id, accountId))
  owner = { userId: o, accountId, role: grantFor('titolare') }
  const s = (await createTestUser()).userId
  await memberWithRole(accountId, s, 'collaboratore')
  staff = { userId: s, accountId, role: grantFor('collaboratore') }
  const [c] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna', email: 'anna@example.com' }).returning({ id: contacts.id })
  anna = c.id
  const d = await createDealFor(owner, { title: 'Bagno Anna', valueCents: 100000, contactId: anna, ownerUserId: staff.userId })
  dealId = d.ok ? d.data.id : ''
})

async function automation(trigger: Record<string, unknown>) {
  const [a] = await adminDb
    .insert(automations)
    .values({
      accountId,
      name: 'Vendite',
      kind: 'trigger',
      status: 'active',
      trigger,
      reentry: 'every',
      reentryDays: 1,
      steps: [
        { id: 'w', type: 'wait', days: 2 },
        { id: 'r', type: 'reminder', title: 'Richiamare {{nome}}', inDays: 1, assignTo: 'deal_owner' },
      ],
      activatedAt: new Date(),
    })
    .returning()
  return a
}

async function sentQuote(day: string) {
  const r = await createQuoteFor(owner, { dealId })
  const id = r.ok ? r.data.id : ''
  await saveQuoteFor(owner, id, { lines: [{ name: 'Lavoro', quantity: 1, unitPriceCents: 1000, vatRate: 22 }] })
  await markQuoteGivenFor(owner, id)
  await adminDb
    .update(quotes)
    .set({ sentAt: romeMorning(day) })
    .where(eq(quotes.id, id))
  return id
}
const entries = (id: string) => adminDb.select().from(automationEnrollments).where(eq(automationEnrollments.automationId, id))

test('a quote without an answer for 7 days: the person enters once; the reminder goes to the owner of the deal', async () => {
  const a = await automation({ type: 'quote_no_reply', days: 7 })
  const q = await sentQuote('2026-12-01')
  await runDaily(romeMorning('2026-12-07'))
  expect(await entries(a.id)).toHaveLength(0)
  await runDaily(romeMorning('2026-12-08'))
  await runDaily(romeMorning('2026-12-08'))
  const list = await entries(a.id)
  expect(list).toHaveLength(1)
  expect(list[0]).toMatchObject({ contactId: anna, entryKey: `quote:${q}`, context: { quoteId: q, dealId } })

  await runAutomationsOnce({ now: romeMorning('2026-12-08') }) // the wait
  await runAutomationsOnce({ now: romeMorning('2026-12-10') })
  const [r] = await adminDb.select().from(reminders).where(eq(reminders.automationId, a.id))
  expect(r).toMatchObject({ title: 'Richiamare Anna', dueOn: '2026-12-11', assignedUserId: staff.userId, contactId: anna, dealId })
  // The collaborator sees it among their reminders.
  expect((await withUserDb(staff.userId, tx => listReminders(tx, accountId, staff.userId))).map(x => x.title)).toEqual(['Richiamare Anna'])
})

test('the answer arrives while waiting: the person leaves and no reminder is made', async () => {
  const a = await automation({ type: 'quote_no_reply', days: 7 })
  const q = await sentQuote('2026-12-01')
  await runDaily(romeMorning('2026-12-08'))
  await runAutomationsOnce({ now: romeMorning('2026-12-08') })
  await answerQuoteFor(owner, q, 'accepted')
  await runAutomationsOnce({ now: romeMorning('2026-12-10') })
  const [e] = await entries(a.id)
  expect(e).toMatchObject({ status: 'exited', exitReason: 'Il preventivo ha avuto una risposta' })
  expect(await adminDb.select().from(reminders).where(eq(reminders.automationId, a.id))).toEqual([])
})

test('a deal stuck in the same stage: once per stage; leaves when it moves', async () => {
  const a = await automation({ type: 'deal_stuck', days: 14 })
  await adminDb
    .update(deals)
    .set({ stageChangedAt: romeMorning('2026-12-01') })
    .where(eq(deals.id, dealId))
  await runDaily(romeMorning('2026-12-15'))
  await runDaily(romeMorning('2026-12-15'))
  expect(await entries(a.id)).toHaveLength(1)
  const [stage] = await adminDb.select().from(salesStages).where(eq(salesStages.name, 'In trattativa'))
  await moveDealFor(owner, dealId, stage.id)
  await runAutomationsOnce({ now: romeMorning('2026-12-15') })
  const [e] = await entries(a.id)
  expect(e).toMatchObject({ status: 'exited', exitReason: 'La trattativa si è mossa' })
})

test('without the sales part: no sales start, no reminder step, no template', () => {
  const ctx: ValidationCtx = {
    modules: { ...allOn, sales: false },
    role: grantFor('titolare'),
    emails: new Set(),
    lists: new Set(),
    segments: new Set(),
    tags: new Set(),
    forms: new Set(),
    rewards: new Set(),
    campaigns: new Set(),
    dateFields: new Set(),
  }
  const step = { id: 'r', type: 'reminder', title: 'x', inDays: 0, assignTo: 'owner' }
  expect(validateAutomation({ kind: 'trigger', trigger: { type: 'deal_stuck', days: 7 }, steps: [step] }, ctx).ok).toBe(false)
  expect(validateAutomation({ kind: 'trigger', trigger: { type: 'birthday', daysBefore: 0 }, steps: [step] }, ctx).ok).toBe(false)
  expect(validateAutomation({ kind: 'trigger', trigger: { type: 'deal_stuck', days: 7 }, steps: [step] }, { ...ctx, modules: allOn }).ok).toBe(true)
  expect(templatesForModules({ ...allOn, sales: false }, true).map(t => t.key)).not.toContain('preventivo')
  expect(templatesForModules(allOn, true).map(t => t.key)).toContain('preventivo')
  const t = AUTOMATION_TEMPLATES.find(x => x.key === 'preventivo')!
  expect(t.steps.map(s => s.type)).toEqual(['email', 'reminder'])
})
