import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { automationEmails, automations, campaigns, consents, contacts, listSubscriptions, mailingLists, notifications } from '@/db/schema'
import { approveIssueFor, prepareIssues, skipUnapprovedIssues, unapproveIssueFor } from '@/features/automations/newsletter'
import { processDueCampaigns, sendCampaignFor, summaryFor } from '@/features/campaigns/send'
import { updateCampaignFor } from '@/features/campaigns/service'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx
let helper: ServiceCtx
let accountId: string
let newsletterId: string
const DAY = 86_400_000
/** Every Tuesday at 10:00 Rome; the issue of 8 December 2026 is at 9:00 UTC. */
const ISSUE = new Date('2026-12-08T09:00:00Z')
const PREPARE = new Date(ISSUE.getTime() - 3 * DAY + 60_000)

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  const h = await createTestUser()
  await memberWithRole(accountId, h.userId, 'collaboratore')
  helper = { userId: h.userId, accountId, role: grantFor('collaboratore') }

  const [list] = await adminDb.insert(mailingLists).values({ accountId, name: 'Newsletter' }).returning()
  const [anna] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna', email: 'anna@example.com' }).returning()
  await adminDb.insert(consents).values({ accountId, contactId: anna.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
  await adminDb.insert(listSubscriptions).values({ accountId, listId: list.id, contactId: anna.id, status: 'subscribed', source: 'manual' })
  const [n] = await adminDb
    .insert(automations)
    .values({
      accountId,
      name: 'Novità del martedì',
      kind: 'newsletter',
      status: 'active',
      trigger: { type: 'audience', lists: [list.id], segments: [] },
      schedule: { every: 'week', weekday: 2, time: '10:00', prepareDaysBefore: 3 },
    })
    .returning()
  newsletterId = n.id
  await adminDb.insert(automationEmails).values({
    accountId,
    automationId: n.id,
    name: 'Modello',
    subject: 'Il martedì di {{attivita}}',
    blocks: [{ id: 'h', type: 'heading', text: 'Novità', align: 'left' }],
  })
})

const issues = () => adminDb.select().from(campaigns).where(eq(campaigns.automationId, newsletterId)).orderBy(campaigns.scheduledAt)

async function approve(ctx: ServiceCtx, id: string) {
  const s = await summaryFor(ctx, id, PREPARE)
  if (!s.ok) throw new Error(s.error)
  return approveIssueFor(ctx, id, s.data.token, PREPARE)
}

describe('issues of a newsletter', () => {
  test('the draft is born 3 days before, once even with two turns of the worker, with the model', async () => {
    expect(await prepareIssues(new Date(ISSUE.getTime() - 3 * DAY - 60_000))).toBe(0)
    await Promise.all([prepareIssues(PREPARE), prepareIssues(PREPARE)])
    await prepareIssues(PREPARE)
    const list = await issues()
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ status: 'draft', subject: 'Il martedì di {{attivita}}', scheduledAt: ISSUE })
    expect(list[0].name).toMatch(/^Novità del martedì · 8 dicembre/)
    const [n] = await adminDb.select().from(notifications).where(eq(notifications.userId, owner.userId))
    expect(n.title).toBe('Uscita della newsletter “Novità del martedì” da approvare')
  })

  test('the next issue copies the last one', async () => {
    await prepareIssues(PREPARE)
    const [first] = await issues()
    await updateCampaignFor(owner, first.id, { content: { subject: 'Martedì: pizza al tartufo', blocks: [{ id: 'f', type: 'footer' }] } })
    await prepareIssues(new Date(PREPARE.getTime() + 7 * DAY))
    const [, second] = await issues()
    expect(second).toMatchObject({ subject: 'Martedì: pizza al tartufo', scheduledAt: new Date(ISSUE.getTime() + 7 * DAY) })
  })

  test('not approved: skipped at its time, with a notice', async () => {
    await prepareIssues(PREPARE)
    expect(await skipUnapprovedIssues(new Date(ISSUE.getTime() - 60_000))).toBe(0)
    expect(await skipUnapprovedIssues(ISSUE)).toBe(1)
    const [i] = await issues()
    expect(i).toMatchObject({ status: 'skipped', sendError: 'Non approvata in tempo' })
    const titles = (await adminDb.select().from(notifications)).map(n => n.title)
    expect(titles).toContain(`“${i.name}” non è partita`)
  })

  test('approved through the summary: it leaves at its time', async () => {
    await prepareIssues(PREPARE)
    const [i] = await issues()
    expect(await approve(owner, i.id)).toMatchObject({ ok: true })
    expect((await issues())[0]).toMatchObject({ status: 'scheduled', approvedBy: owner.userId })
    await skipUnapprovedIssues(ISSUE)
    await processDueCampaigns(ISSUE)
    expect((await issues())[0].status).toBe('sending')
  })

  test('approved, changed and not approved again: skipped', async () => {
    await prepareIssues(PREPARE)
    const [i] = await issues()
    await approve(owner, i.id)
    expect(await updateCampaignFor(helper, i.id, { content: { subject: 'Cambiata', blocks: [] } })).toMatchObject({ ok: true })
    expect((await issues())[0]).toMatchObject({ status: 'draft', approvedBy: null, approvedAt: null })
    await skipUnapprovedIssues(ISSUE)
    expect((await issues())[0].status).toBe('skipped')
  })

  test('the approval can be taken away', async () => {
    await prepareIssues(PREPARE)
    const [i] = await issues()
    await approve(owner, i.id)
    expect(await unapproveIssueFor(owner, i.id)).toMatchObject({ ok: true })
    expect((await issues())[0]).toMatchObject({ status: 'draft', approvedBy: null })
  })

  test('who has only automations.edit does not approve, neither from the service nor from the database', async () => {
    await prepareIssues(PREPARE)
    const [i] = await issues()
    expect(await approve(helper, i.id)).toMatchObject({ ok: false, code: 'forbidden' })
    // The collaborator can send ordinary campaigns, but an issue is not sent: it is approved.
    const s = await summaryFor(helper, i.id, PREPARE)
    if (!s.ok) throw new Error(s.error)
    expect(await sendCampaignFor(helper, i.id, { at: 'now' }, s.data.token, PREPARE)).toMatchObject({ ok: false, code: 'conflict' })
    await expect(
      withUserDb(helper.userId, tx =>
        tx.update(campaigns).set({ status: 'scheduled', approvedBy: helper.userId, approvedAt: new Date() }).where(eq(campaigns.id, i.id)),
      ),
    ).rejects.toThrow()
    await expect(withUserDb(helper.userId, tx => tx.update(campaigns).set({ scheduledAt: new Date() }).where(eq(campaigns.id, i.id)))).rejects.toThrow()
    expect((await issues())[0].status).toBe('draft')
  })
})

describe('a newsletter paused', () => {
  test('its issue approved before the pause does not leave', async () => {
    await prepareIssues(PREPARE)
    const [issue] = await issues()
    expect(await approve(owner, issue.id)).toMatchObject({ ok: true })
    await adminDb.update(automations).set({ status: 'paused' }).where(eq(automations.id, newsletterId))
    await skipUnapprovedIssues(ISSUE)
    expect((await issues())[0]).toMatchObject({ status: 'skipped', sendError: 'La newsletter era in pausa o spenta' })
  })
})
