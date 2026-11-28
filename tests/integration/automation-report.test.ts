import { beforeEach, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { automationEmails, automationEnrollments, automations, campaigns, contacts, emailMessages, orders } from '@/db/schema'
import { campaignReport } from '@/features/campaigns/report'
import { automationReport, reportPeople } from '@/features/automations/report'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx
let marketing: ServiceCtx
let accountId: string
let autoId: string
let emailA: string
let emailB: string
const DAY = 86_400_000
const NOW = new Date('2026-12-10T10:00:00Z')
const sentAt = new Date(NOW.getTime() - 5 * DAY)

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  const m = await createTestUser()
  await memberWithRole(accountId, m.userId, 'marketing')
  marketing = { userId: m.userId, accountId, role: grantFor('marketing') }
  const [a] = await adminDb
    .insert(automations)
    .values({ accountId, name: 'Benvenuto', kind: 'sequence', status: 'active', trigger: { type: 'first_order' }, steps: [] })
    .returning()
  autoId = a.id
  const [ea, eb] = await adminDb
    .insert(automationEmails)
    .values([
      { accountId, automationId: a.id, name: 'Benvenuto', subject: 'x', blocks: [] },
      { accountId, automationId: a.id, name: 'Il consiglio', subject: 'x', blocks: [] },
    ])
    .returning()
  emailA = ea.id
  emailB = eb.id
})

async function person(name: string, status: 'active' | 'done' | 'exited', exitReason?: string) {
  const [c] = await adminDb
    .insert(contacts)
    .values({ accountId, firstName: name, email: `${name.toLowerCase()}@example.com` })
    .returning()
  const [e] = await adminDb
    .insert(automationEnrollments)
    .values({
      accountId,
      automationId: autoId,
      contactId: c.id,
      entryKey: 'once',
      via: 'other',
      status,
      exitReason: exitReason ?? null,
      enteredAt: sentAt,
      wakeAt: sentAt,
    })
    .returning()
  return { contactId: c.id, enrollmentId: e.id }
}

function mail(p: { contactId: string; enrollmentId: string }, emailId: string, extra: Partial<typeof emailMessages.$inferInsert> = {}) {
  return adminDb.insert(emailMessages).values({
    accountId,
    automationId: autoId,
    enrollmentId: p.enrollmentId,
    stepId: emailId === emailA ? 's1' : 's2',
    contactId: p.contactId,
    toEmail: 'x@example.com',
    kind: 'automation',
    subject: 'x',
    status: 'delivered',
    sentAt,
    queuedAt: sentAt,
    body: { automationEmailId: emailId },
    ...extra,
  })
}

describe('results of an automation', () => {
  test('the numbers match the rows; each number opens its people', async () => {
    const anna = await person('Anna', 'active')
    const bruno = await person('Bruno', 'done')
    const carla = await person('Carla', 'exited', 'Disiscritta')
    await mail(anna, emailA, { clicks: 1, firstClickAt: sentAt, lastClickAt: sentAt })
    await mail(bruno, emailA)
    await mail(bruno, emailB, { unsubscribedAt: sentAt })
    await mail(carla, emailA, { status: 'skipped', sentAt: null, skipReason: 'Senza consenso' })

    const r = await withUserDb(owner.userId, tx => automationReport(tx, accountId, autoId, owner.role, '30', NOW))
    expect(r).toMatchObject({ entered: 3, inside: 1, done: 1, exited: [{ reason: 'Disiscritta', n: 1 }] })
    expect(r.emails).toEqual([
      { emailId: emailA, name: 'Benvenuto', sent: 2, clicked: 1, clickRate: 0.5, unsubscribed: 0, skipped: [{ reason: 'Senza consenso', n: 1 }] },
      { emailId: emailB, name: 'Il consiglio', sent: 1, clicked: 0, clickRate: 0, unsubscribed: 1, skipped: [] },
    ])
    expect(r.weeks).toHaveLength(12)
    expect(r.weeks.reduce((n, w) => n + w.entered, 0)).toBe(3)
    expect(r.weeks.reduce((n, w) => n + w.sent, 0)).toBe(3)

    const names = async (key: Parameters<typeof reportPeople>[3]) =>
      (await withUserDb(owner.userId, tx => reportPeople(tx, accountId, autoId, key, '30', NOW))).map(p => p.name)
    expect(await names('inside')).toEqual(['Anna'])
    expect(await names('entered')).toEqual(['Anna', 'Bruno', 'Carla'])
    expect(await names(`clicked:${emailA}`)).toEqual(['Anna'])
    expect(await names(`unsubscribed:${emailB}`)).toEqual(['Bruno'])
    // Outside the period nothing counts.
    const later = new Date(NOW.getTime() + 60 * DAY)
    expect(await withUserDb(owner.userId, tx => automationReport(tx, accountId, autoId, owner.role, '30', later))).toMatchObject({ entered: 0 })
  })

  test('sales: hidden without orders.view; an order goes to the email clicked last, campaign or automation', async () => {
    const anna = await person('Anna', 'active')
    const [c] = await adminDb.insert(campaigns).values({ accountId, name: 'Novembre', status: 'sent', subject: 'x', blocks: [] }).returning()
    const t1 = new Date(sentAt.getTime() + DAY)
    const t2 = new Date(sentAt.getTime() + 2 * DAY)
    await adminDb.insert(emailMessages).values({
      accountId,
      campaignId: c.id,
      contactId: anna.contactId,
      toEmail: 'anna@example.com',
      kind: 'campaign',
      subject: 'x',
      status: 'delivered',
      sentAt,
      clicks: 1,
      firstClickAt: t1,
      lastClickAt: t1,
    })
    await mail(anna, emailA, { clicks: 1, firstClickAt: t2, lastClickAt: t2 })
    await adminDb.insert(orders).values({
      accountId,
      contactId: anna.contactId,
      channel: 'banco',
      status: 'completed',
      totalCents: 2500,
      paidCents: 2500,
      orderedAt: new Date(t2.getTime() + DAY),
    })
    const report = await withUserDb(owner.userId, tx => automationReport(tx, accountId, autoId, owner.role, '30', NOW))
    expect(report.sales).toEqual({ orders: 1, totalCents: 2500 })
    expect((await withUserDb(owner.userId, tx => campaignReport(tx, accountId, c.id, owner.role))).sales).toEqual({ orders: 0, totalCents: 0 })
    expect((await withUserDb(marketing.userId, tx => automationReport(tx, accountId, autoId, marketing.role, '30', NOW))).sales).toBeUndefined()
  })
})
