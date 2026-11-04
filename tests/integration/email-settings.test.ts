import { beforeEach, describe, expect, test } from 'vitest'
import { withUserDb } from '@/db/client'
import { uploadEmailImageFor } from '@/features/email/images'
import { getEmailSettings, saveEmailSettingsFor } from '@/features/email/settings'
import { listTemplates, saveTemplateFor } from '@/features/email/templates-saved'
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

const style = { senderName: 'Da Lucia', replyTo: 'info@dalucia.it', primaryColor: '#c4253f', footerText: 'Via Roma 1, Cagliari', website: 'https://dalucia.it' }

describe('style of the emails', () => {
  test('without a saved style the sender is the business name, with the Studio colour', async () => {
    expect(await withUserDb(owner.userId, tx => getEmailSettings(tx, accountId))).toMatchObject({ senderName: 'Pizzeria Da Lucia', primaryColor: '#5b45d6' })
  })

  test('marketing saves the style, then it is read back', async () => {
    expect(await saveEmailSettingsFor(as.marketing!, style)).toMatchObject({ ok: true })
    expect(await withUserDb(owner.userId, tx => getEmailSettings(tx, accountId))).toMatchObject(style)
  })

  test('the cash desk cannot change it', async () => {
    expect(await saveEmailSettingsFor(as.cassa!, style)).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('a wrong colour, reply address or site is refused', async () => {
    expect(await saveEmailSettingsFor(owner, { ...style, primaryColor: 'rosso' })).toMatchObject({ ok: false, code: 'invalid' })
    expect(await saveEmailSettingsFor(owner, { ...style, replyTo: 'non-una-email' })).toMatchObject({ ok: false, code: 'invalid' })
    expect(await saveEmailSettingsFor(owner, { ...style, website: 'http://dalucia.it' })).toMatchObject({ ok: false, code: 'invalid' })
  })
})

describe('images of the emails', () => {
  const file = (bytes: number, type: string) => new File([new Uint8Array(bytes)], 'foto.png', { type })

  test('a file over 2 MB or that is not an image is refused', async () => {
    expect(await uploadEmailImageFor(owner, file(3 * 1024 * 1024, 'image/png'))).toMatchObject({ ok: false, code: 'invalid' })
    expect(await uploadEmailImageFor(owner, file(10, 'text/html'))).toMatchObject({ ok: false, code: 'invalid' })
  })

  test('the cash desk cannot upload images', async () => {
    expect(await uploadEmailImageFor(as.cassa!, file(10, 'image/png'))).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('an image is stored under the business and gets a public https address', async () => {
    const r = await uploadEmailImageFor(owner, file(100, 'image/png'))
    if (!r.ok) throw new Error(r.error)
    expect(r.data.url).toMatch(new RegExp(`/storage/v1/object/public/email-images/${accountId}/.+\\.png$`))
  })
})

test('the business saves its own templates, the cash desk does not', async () => {
  const content = { subject: 'Promo', blocks: [{ id: 'f', type: 'footer' as const }] }
  expect(await saveTemplateFor(as.marketing!, { name: 'Promo di novembre', category: 'promozione', content })).toMatchObject({ ok: true })
  expect(await saveTemplateFor(as.cassa!, { name: 'X', category: 'altro', content })).toMatchObject({ ok: false, code: 'forbidden' })
  expect((await withUserDb(owner.userId, tx => listTemplates(tx, accountId))).map(t => t.name)).toEqual(['Promo di novembre'])
})

test('a saved template keeps only the safe part of the text (no scripts reach the editor of a colleague)', async () => {
  const content = { subject: 'Promo', blocks: [{ id: 't', type: 'text' as const, html: '<p>Ciao<img src=x onerror=alert(1)><script>x</script></p>', align: 'left' as const }] }
  const r = await saveTemplateFor(owner, { name: 'Con script', category: 'altro', content })
  if (!r.ok) throw new Error(r.error)
  const [t] = await withUserDb(owner.userId, tx => listTemplates(tx, accountId))
  expect((t.content.blocks[0] as { html: string }).html).toBe('<p>Ciao</p>')
})
