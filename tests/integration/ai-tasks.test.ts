import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { accounts, aiUsage, emailMessages } from '@/db/schema'
import { askReportFor } from '@/features/ai/tasks/report'
import { draftCampaignFor, draftReplyFor } from '@/features/ai/tasks/email'
import { createContactFor } from '@/features/contacts/service'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx
const modules = { loyalty: true, orders: true, sales: true, campaigns: true, events: true }

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

const used = async () => (await adminDb.select().from(aiUsage).where(eq(aiUsage.accountId, ctx.accountId))).filter(r => r.status === 'done').reduce((t, r) => t + r.credits, 0)

describe('bozze di email', () => {
  test('due bozze con i blocchi dell’editor e nessuna email in coda', async () => {
    await adminDb.update(accounts).set({ ai: { tone: 'Diamo del tu' } }).where(eq(accounts.id, ctx.accountId))
    const r = await draftCampaignFor(ctx, { kind: 'campaign', brief: 'promo di Natale', length: 'media' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data).toHaveLength(2)
    expect(r.data[0].blocks[0]).toMatchObject({ type: 'heading' })
    expect(r.data[0].blocks.some(b => b.type === 'button' && b.href === '{{sito}}')).toBe(true)
    expect(await adminDb.select().from(emailMessages)).toHaveLength(0)
    expect(await used()).toBe(1)
  })

  test('un campo che il CRM non conosce fa scartare la bozza e restituisce il credito', async () => {
    const r = await draftCampaignFor(ctx, { kind: 'campaign', brief: '[[campo inventato]]', length: 'breve' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('{{cognome}}')
    expect(await used()).toBe(0)
  })

  test('chi non può modificare le campagne non chiede bozze', async () => {
    const r = await draftCampaignFor({ ...ctx, role: grantFor('cassa') }, { kind: 'campaign', brief: 'x', length: 'breve' })
    expect(r).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await adminDb.select().from(aiUsage)).toHaveLength(0)
  })

  test('risposta a una persona: solo testo, senza campi tra graffe, niente in coda', async () => {
    const c = await createContactFor(ctx, { firstName: 'Giulia', lastName: 'Rossi', email: 'giulia@example.com' })
    if (!c.ok) throw new Error(c.error)
    const r = await draftReplyFor(ctx, c.data.id, 'confermare l’appuntamento')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.data.text).toContain('Giulia')
    expect(await adminDb.select().from(emailMessages)).toHaveLength(0)
  })
})

describe('report a parole', () => {
  test('una domanda diventa un report valido, eseguito con il ruolo', async () => {
    const r = await askReportFor({ ...ctx, modules }, 'quanto ho venduto negli ultimi mesi?')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.data.spec).toMatchObject({ source: 'orders', measure: { op: 'sum', field: 'total' } })
    expect(await used()).toBe(1)
  })

  test.each([
    ['quali sono i prodotti più venduti?', 'products'],
    ['quante persone passano da lead a cliente?', 'stages'],
    ['attività in ritardo per persona', 'tasks'],
    ['presenti all’ultimo evento', 'events'],
    ['quanti invii dei moduli ogni mese?', 'forms'],
    ['aperture delle campagne', 'emails'],
  ])('le fonti nuove della tappa 12: “%s” → %s', async (question, source) => {
    const r = await askReportFor({ ...ctx, modules }, question)
    expect(r.ok ? r.data.spec.source : r.error).toBe(source)
  })

  test('un campo inventato viene rifiutato e non consuma crediti', async () => {
    const r = await askReportFor({ ...ctx, modules }, '[[campo inventato]]')
    expect(r.ok).toBe(false)
    expect(await used()).toBe(0)
  })

  test('una fonte che il ruolo non vede viene rifiutata anche se l’IA la propone', async () => {
    const r = await askReportFor({ ...ctx, role: grantFor('marketing'), modules }, '[[fonte nascosta]]')
    expect(r.ok).toBe(false)
    expect(await used()).toBe(0)
  })

  test('una domanda impossibile riceve la spiegazione', async () => {
    const r = await askReportFor({ ...ctx, modules }, 'che tempo farà domani? meteo')
    expect(r).toMatchObject({ ok: false })
    if (!r.ok) expect(r.error).toContain('meteo')
  })
})
