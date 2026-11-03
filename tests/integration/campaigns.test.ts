import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { campaigns, emailMessages } from '@/db/schema'
import { createCampaignFor, sendTestEmailFor, updateCampaignFor } from '@/features/campaigns/service'
import { saveTemplateFor } from '@/features/email/templates-saved'
import { grantFor, type PresetKey } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, memberWithRole, resetDb } from './helpers'

let owner: ServiceCtx
let accountId: string
const as: Partial<Record<PresetKey, ServiceCtx>> = {}

beforeEach(async () => {
  await resetDb()
  const o = await createTestUser()
  accountId = (await createTestAccount(o.userId, 'Pizzeria Da Lucia')).accountId
  owner = { userId: o.userId, accountId, role: grantFor('titolare') }
  for (const preset of ['marketing', 'cassa'] as const) {
    const u = await createTestUser()
    await memberWithRole(accountId, u.userId, preset)
    as[preset] = { userId: u.userId, accountId, role: grantFor(preset) }
  }
})

const row = async (id: string) => (await adminDb.select().from(campaigns).where(eq(campaigns.id, id)))[0]

describe('drafts of campaigns', () => {
  test('a draft from a ready-made template takes its name and content', async () => {
    const r = await createCampaignFor(as.marketing!, { from: { templateKey: 'ristorazione-promozione' } })
    if (!r.ok) throw new Error(r.error)
    const c = await row(r.data.id)
    expect(c).toMatchObject({ status: 'draft', name: 'Promozione · Ristorazione', subject: 'Questa settimana da {{attivita}}' })
    expect((c.blocks as { type: string }[]).map(b => b.type)).toEqual(['logo', 'heading', 'text', 'button', 'footer'])
  })

  test('a draft from a template saved by the business', async () => {
    const t = await saveTemplateFor(owner, {
      name: 'Promo di novembre',
      category: 'promozione',
      content: { subject: 'Novembre', blocks: [{ id: 'f', type: 'footer' }] },
    })
    if (!t.ok) throw new Error(t.error)
    const r = await createCampaignFor(owner, { from: { templateId: t.data.id } })
    if (!r.ok) throw new Error(r.error)
    expect(await row(r.data.id)).toMatchObject({ name: 'Promo di novembre', subject: 'Novembre' })
  })

  test('an empty email', async () => {
    const r = await createCampaignFor(owner, { from: { blank: true } })
    if (!r.ok) throw new Error(r.error)
    expect(await row(r.data.id)).toMatchObject({ name: 'Nuova campagna', status: 'draft' })
  })

  test('the cash desk cannot create campaigns', async () => {
    expect(await createCampaignFor(as.cassa!, { from: { blank: true } })).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('saving cleans the text of the blocks and refuses an invalid email', async () => {
    const r = await createCampaignFor(owner, { from: { blank: true } })
    if (!r.ok) throw new Error(r.error)
    const content = { subject: 'Ciao', blocks: [{ id: 't', type: 'text' as const, html: '<p>Ciao<script>x</script></p>', align: 'left' as const }] }
    expect(await updateCampaignFor(owner, r.data.id, { name: 'Prova', content })).toMatchObject({ ok: true })
    expect(((await row(r.data.id)).blocks as { html: string }[])[0].html).toBe('<p>Ciao</p>')
    expect(await updateCampaignFor(owner, r.data.id, { content: { subject: '', blocks: [] } })).toMatchObject({ ok: false, code: 'invalid' })
  })

  test('only a draft can be changed', async () => {
    const r = await createCampaignFor(owner, { from: { blank: true } })
    if (!r.ok) throw new Error(r.error)
    await adminDb.update(campaigns).set({ status: 'sent' }).where(eq(campaigns.id, r.data.id))
    expect(await updateCampaignFor(owner, r.data.id, { name: 'Cambio' })).toMatchObject({ ok: false, code: 'conflict' })
  })
})

describe('test email', () => {
  const content = { subject: 'Offerta di novembre', blocks: [{ id: 'h', type: 'heading' as const, text: 'Ciao {{nome}}', align: 'left' as const }] }

  test('goes to the address of the person who asks, with "[Prova]" before the subject', async () => {
    expect(await sendTestEmailFor(as.marketing!, 'marketing@example.com', content)).toMatchObject({ ok: true })
    const [m] = await adminDb.select().from(emailMessages).where(eq(emailMessages.kind, 'test'))
    expect(m).toMatchObject({ toEmail: 'marketing@example.com', subject: '[Prova] Offerta di novembre', status: 'queued', contactId: null })
  })

  test('at most 10 an hour for each person', async () => {
    for (let i = 0; i < 10; i++) expect(await sendTestEmailFor(owner, 'titolare@example.com', content)).toMatchObject({ ok: true })
    expect(await sendTestEmailFor(owner, 'titolare@example.com', content)).toMatchObject({ ok: false, code: 'invalid' })
  })

  test('the cash desk cannot send test emails', async () => {
    expect(await sendTestEmailFor(as.cassa!, 'cassa@example.com', content)).toMatchObject({ ok: false, code: 'forbidden' })
  })
})
