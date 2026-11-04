import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { campaigns, contacts, emailMessages, orders, segmentMembers } from '@/db/schema'
import { campaignReport, peopleByOutcome, recipientsCsvFor, segmentFromOutcomeFor } from '@/features/campaigns/report'
import { grantFor, type PresetKey } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx
let accountId: string
let campaignId: string
const as: Partial<Record<PresetKey, ServiceCtx>> = {}
const DAY = 86_400_000
const sentAt = new Date('2026-10-01T09:00:00Z')

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId)).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  for (const preset of ['marketing', 'cassa'] as const) {
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, preset)
    as[preset] = { userId: u.userId, accountId, role: grantFor(preset) }
  }
  campaignId = await campaign('Promo di ottobre')
})

async function campaign(name: string) {
  const [c] = await adminDb.insert(campaigns).values({ accountId, name, subject: 'x', blocks: [], status: 'sent', sentAt }).returning({ id: campaigns.id })
  return c.id
}

async function recipient(name: string, m: Partial<typeof emailMessages.$inferInsert>, campaign = campaignId) {
  const [p] = await adminDb.insert(contacts).values({ accountId, firstName: name, email: `${name.toLowerCase()}@example.com` }).returning({ id: contacts.id })
  await adminDb.insert(emailMessages).values({ accountId, campaignId: campaign, contactId: p.id, toEmail: `${name.toLowerCase()}@example.com`, kind: 'campaign', subject: 'x', status: 'delivered', sentAt, ...m })
  return p.id
}

const order = (contactId: string, cents: number, at: Date) =>
  adminDb.insert(orders).values({ accountId, contactId, channel: 'banco', status: 'completed', totalCents: cents, paidCents: cents, orderedAt: at })

describe('results of a campaign', () => {
  let anna: string
  let dora: string
  beforeEach(async () => {
    const click = new Date(sentAt.getTime() + DAY)
    anna = await recipient('Anna', { clicks: 1, firstClickAt: click, lastClickAt: click, openedAt: click })
    await recipient('Bruno', { openedAt: click })
    await recipient('Carla', { status: 'bounced' })
    dora = await recipient('Dora', { clicks: 2, firstClickAt: click, lastClickAt: click })
    await order(anna, 2500, new Date(click.getTime() + 3 * DAY))
    await order(dora, 4000, new Date(click.getTime() + 9 * DAY))
  })

  test('the numbers, clicks first, and the sales of the orders within 7 days of the click', async () => {
    const r = await withUserDb(owner.userId, tx => campaignReport(tx, accountId, campaignId, owner.role))
    expect(r).toMatchObject({ sent: 4, delivered: 3, bounced: 1, opened: 2, clicked: 2 })
    expect(r.clickRate).toBeCloseTo(2 / 3)
    expect(r.sales).toEqual({ orders: 1, totalCents: 2500 })
  })

  test('a role that does not see orders gets no sales', async () => {
    const r = await withUserDb(as.marketing!.userId, tx => campaignReport(tx, accountId, campaignId, as.marketing!.role))
    expect(r.sales).toBeUndefined()
    expect(r.clicked).toBe(2)
  })

  test('the people behind a number, and a segment made of them', async () => {
    const clicked = await withUserDb(owner.userId, tx => peopleByOutcome(tx, accountId, campaignId, 'clicked'))
    expect(clicked.map(p => p.name).sort()).toEqual(['Anna', 'Dora'])
    const s = await segmentFromOutcomeFor(owner, campaignId, 'clicked', 'Hanno cliccato a ottobre')
    if (!s.ok) throw new Error(s.error)
    const members = await adminDb.select().from(segmentMembers).where(eq(segmentMembers.segmentId, s.data.id))
    expect(members.map(m => m.entityId).sort()).toEqual([anna, dora].sort())
  })

  test('the recipients as a file for Excel, only with the permission to export', async () => {
    const r = await recipientsCsvFor(owner, campaignId)
    if (!r.ok) throw new Error(r.error)
    expect(r.data.csv.split('\r\n')[0]).toBe('﻿Nome;Email;Esito')
    expect(r.data.csv).toContain('Anna;anna@example.com;Cliccata')
    expect(r.data.csv).toContain('Carla;carla@example.com;Rimbalzata')
    expect(await recipientsCsvFor(as.cassa!, campaignId)).toMatchObject({ ok: false, code: 'forbidden' })
  })
})

test('an order goes to the campaign clicked last before it, not to both', async () => {
  const first = await campaign('Prima')
  const second = await campaign('Seconda')
  const t1 = new Date(sentAt.getTime() + DAY)
  const t2 = new Date(sentAt.getTime() + 2 * DAY)
  const [p] = await adminDb.insert(contacts).values({ accountId, firstName: 'Elena', email: 'elena@example.com' }).returning({ id: contacts.id })
  await adminDb.insert(emailMessages).values([
    { accountId, campaignId: first, contactId: p.id, toEmail: 'elena@example.com', kind: 'campaign', subject: 'x', status: 'delivered', sentAt, clicks: 1, firstClickAt: t1, lastClickAt: t1 },
    { accountId, campaignId: second, contactId: p.id, toEmail: 'elena@example.com', kind: 'campaign', subject: 'x', status: 'delivered', sentAt, clicks: 1, firstClickAt: t2, lastClickAt: t2 },
  ])
  await order(p.id, 3000, new Date(t2.getTime() + DAY))
  const report = (id: string) => withUserDb(owner.userId, tx => campaignReport(tx, accountId, id, owner.role))
  expect((await report(first)).sales).toEqual({ orders: 0, totalCents: 0 })
  expect((await report(second)).sales).toEqual({ orders: 1, totalCents: 3000 })
})
