import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { aiUsage, plans } from '@/db/schema'
import { HELP_MONTHLY_CAP } from '@/features/ai/credits'
import { askHelpFor, SERIOUS_CATEGORIES, type SeriousCategory } from '@/features/ai/tasks/help'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('sola_lettura') }
})
afterEach(() => vi.unstubAllEnvs())

const ask = (question: string) => askHelpFor(ctx, { question, page: '/contatti', history: [] })

describe('chiedi all’aiuto', () => {
  test('risposta dalla guida, con i link alle sezioni; nessun credito usato, anche in sola lettura', async () => {
    const r = await ask('come esporto i contatti?')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data).toMatchObject({ mode: 'ai', found: true, serious: null })
    expect(r.data.links.length).toBeGreaterThan(0)
    expect(r.data.links[0].href).toMatch(/^\/guida\//)
    const rows = await adminDb.select().from(aiUsage).where(eq(aiUsage.accountId, ctx.accountId))
    expect(rows).toMatchObject([{ task: 'help', credits: 0, status: 'done' }])
  })

  test('anche nel piano Base, che non ha crediti IA', async () => {
    const [base] = await adminDb.select().from(plans).where(eq(plans.key, 'base'))
    expect(base.limits.aiCredits).toBe(0)
    // The test account has no subscription row: the trial. The help does not look at the credits anyway.
    expect((await ask('come esporto i contatti?')).ok).toBe(true)
  })

  test('una funzione che non esiste: lo dice, senza link', async () => {
    const r = await ask('come attivo il teletrasporto dei clienti?')
    expect(r).toMatchObject({ ok: true, data: { found: false, links: [] } })
  })

  test.each(SERIOUS_CATEGORIES.map(c => [c] as [SeriousCategory]))('caso grave %s: passa a una persona', async category => {
    const questions: Record<SeriousCategory, string> = {
      data: 'mi sono spariti tutti i contatti',
      login: 'il mio collaboratore non riesce a entrare',
      emails: 'una campagna è partita per errore',
      payments: 'mi avete fatto un addebito doppio',
      privacy: 'ho un dubbio sul GDPR',
      person_request: 'un cliente vuole cancellare i suoi dati',
    }
    const r = await ask(questions[category])
    expect(r).toMatchObject({ ok: true, data: { serious: category, links: [] } })
  })

  test('domande del mese finite: risponde la ricerca nella guida', async () => {
    await adminDb.insert(aiUsage).values(Array.from({ length: HELP_MONTHLY_CAP }, () => ({ accountId: ctx.accountId, task: 'help' as const, credits: 0, status: 'done' as const })))
    const r = await ask('come esporto i contatti?')
    expect(r).toMatchObject({ ok: true, data: { mode: 'guide' } })
    if (r.ok) expect(r.data.answer).toContain(`${HELP_MONTHLY_CAP} domande`)
  })

  test('senza IA configurata: la ricerca nella guida', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('AI_PROVIDER', '')
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    const r = await ask('come esporto i contatti?')
    expect(r).toMatchObject({ ok: true, data: { mode: 'guide' } })
    expect(await adminDb.select().from(aiUsage)).toHaveLength(0)
  })

  test('domanda troppo lunga', async () => {
    expect(await ask('x'.repeat(1001))).toMatchObject({ ok: false, code: 'invalid' })
  })
})
