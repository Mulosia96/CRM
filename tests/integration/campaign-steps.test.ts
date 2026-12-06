import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { campaigns, consents, contacts, emailMessages } from '@/db/schema'
import { chooseContentFor, createCampaignFor, updateCampaignFor } from '@/features/campaigns/service'
import { countAudienceFor, sendAdviceFor } from '@/features/campaigns/wizard'
import { createListFor, subscribeFor } from '@/features/mailing-lists/service'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

// Nuova campagna in 5 passi (plan tappa 11, Task 2): the draft made by step 1, the email chosen in step 3, the count of
// step 2 and the advised time of step 4.

let owner: ServiceCtx
let cassa: ServiceCtx
let accountId: string
const row = async (id: string) => (await adminDb.select().from(campaigns).where(eq(campaigns.id, id)))[0]

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  const c = await createTestUser()
  await memberWithRole(accountId, c.userId, 'cassa')
  cassa = { userId: c.userId, accountId, role: grantFor('cassa') }
})

describe('a campaign in 5 steps', () => {
  test('step 1 makes a draft with its name and kind, and no email chosen yet', async () => {
    const r = await createCampaignFor(owner, { name: 'Promozione di dicembre', kind: 'promo' })
    if (!r.ok) throw new Error(r.error)
    expect(await row(r.data.id)).toMatchObject({ name: 'Promozione di dicembre', kind: 'promo', contentChosen: false, status: 'draft', plannedAt: null })
  })

  test('a wrong kind is refused', async () => {
    expect(await createCampaignFor(owner, { name: 'X', kind: 'spam' as never })).toMatchObject({ ok: false, code: 'invalid' })
    const r = await createCampaignFor(owner, { name: 'X' })
    if (!r.ok) throw new Error(r.error)
    expect(await updateCampaignFor(owner, r.data.id, { kind: 'spam' as never })).toMatchObject({ ok: false })
  })

  test('step 3 starts the email from a template and gives it back to the editor', async () => {
    const r = await createCampaignFor(owner, { name: 'Promo', kind: 'promo' })
    if (!r.ok) throw new Error(r.error)
    const c = await chooseContentFor(owner, r.data.id, { templateKey: 'ristorazione-promozione' })
    if (!c.ok) throw new Error(c.error)
    expect(c.data.subject).toBe('Questa settimana da {{attivita}}')
    // The name chosen in step 1 stays.
    expect(await row(r.data.id)).toMatchObject({ name: 'Promo', contentChosen: true, subject: 'Questa settimana da {{attivita}}' })
    expect(await chooseContentFor(owner, r.data.id, { templateKey: 'nessuno' })).toMatchObject({ ok: false, code: 'not_found' })
    expect(await chooseContentFor(cassa, r.data.id, { blank: true })).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('step 4 keeps the chosen time, or none', async () => {
    const r = await createCampaignFor(owner, { name: 'Promo' })
    if (!r.ok) throw new Error(r.error)
    const at = new Date('2027-01-12T09:00:00Z')
    expect(await updateCampaignFor(owner, r.data.id, { plannedAt: at })).toMatchObject({ ok: true })
    expect((await row(r.data.id)).plannedAt).toEqual(at)
    expect(await updateCampaignFor(owner, r.data.id, { plannedAt: null })).toMatchObject({ ok: true })
    expect((await row(r.data.id)).plannedAt).toBeNull()
  })

  test('step 2 counts who would receive it now, as the sending counts', async () => {
    const l = await createListFor(owner, { name: 'Offerte' })
    if (!l.ok) throw new Error(l.error)
    const ids: string[] = []
    for (const [name, consent] of [
      ['Anna', true],
      ['Bruno', false],
    ] as const) {
      const [p] = await adminDb.insert(contacts).values({ accountId, firstName: name, email: `${name.toLowerCase()}@example.com` }).returning({ id: contacts.id })
      if (consent) await adminDb.insert(consents).values({ accountId, contactId: p.id, purpose: 'email_marketing', status: 'granted', source: 'x', noticeText: 'x' })
      ids.push(p.id)
    }
    await subscribeFor(owner, l.data.id, ids, 'manual')
    const audience = { lists: [l.data.id], segments: [], excludeLists: [], excludeSegments: [] }
    expect(await countAudienceFor(owner, audience)).toMatchObject({ ok: true, data: { recipients: 1 } })
    expect(await countAudienceFor(owner, { ...audience, lists: [] })).toMatchObject({ ok: true, data: { recipients: 0 } })
    expect(await countAudienceFor(owner, { ...audience, lists: ['no'] })).toMatchObject({ ok: false, code: 'invalid' })
    expect(await countAudienceFor(cassa, audience)).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('step 4 advises the busiest hour once there are 200 clicks inside the window', async () => {
    const now = new Date('2026-12-06T10:00:00Z')
    expect(await withUserDb(owner.userId, tx => sendAdviceFor(tx, accountId, now))).toMatchObject({ fromClicks: false, local: '2026-12-08T10:00', window: { from: 8, to: 21 } })
    // 210 first clicks on Friday 4 December at 18:xx Rome time (17:xx UTC).
    await adminDb.insert(emailMessages).values(
      Array.from({ length: 210 }, (_, i) => ({
        accountId,
        kind: 'campaign' as const,
        toEmail: `p${i}@example.com`,
        subject: 'x',
        status: 'sent' as const,
        firstClickAt: new Date(`2026-12-04T17:${String(i % 60).padStart(2, '0')}:00Z`),
      })),
    )
    expect(await withUserDb(owner.userId, tx => sendAdviceFor(tx, accountId, now))).toMatchObject({ fromClicks: true, local: '2026-12-11T18:00' })
  })
})
