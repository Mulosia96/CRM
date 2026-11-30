import { beforeEach, describe, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { adminDb } from '@/db/admin'
import { accounts, aiUsage, notifications, subscriptions } from '@/db/schema'
import { warnLimits } from '@/features/billing/daily'
import { aiRoomFor, costMicroUsd, creditsFor, HELP_MONTHLY_CAP } from '@/features/ai/credits'
import { runAiTask } from '@/features/ai/run'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
})

const schema = z.object({ text: z.string() })
const job = (input: string, credits = 1, check?: (d: { text: string }) => string | null) =>
  runAiTask(ctx, { task: 'email', credits, proposesChanges: false, check, request: { system: 'prova', input, schema, fake: i => ({ text: `ok ${i}` }) } })

async function rows() {
  return adminDb.select().from(aiUsage).where(eq(aiUsage.accountId, ctx.accountId))
}

describe('crediti IA', () => {
  test('la prova del Pro ha 100 crediti, il Pro pagato 300, il Base nessuno', async () => {
    expect((await aiRoomFor(ctx.accountId)).limit).toBe(100)
    await adminDb.update(subscriptions).set({ status: 'active' }).where(eq(subscriptions.accountId, ctx.accountId))
    expect((await aiRoomFor(ctx.accountId)).limit).toBe(300)
    await adminDb.update(subscriptions).set({ planKey: 'base' }).where(eq(subscriptions.accountId, ctx.accountId))
    expect((await aiRoomFor(ctx.accountId)).limit).toBe(0)
    const r = await job('ciao')
    expect(r).toMatchObject({ ok: false, code: 'limit_reached' })
    if (!r.ok) expect(r.error).toContain('piano Pro')
  })

  test('una richiesta riuscita consuma i crediti e registra il costo, senza il testo', async () => {
    const r = await job('ciao', 2)
    expect(r).toEqual({ ok: true, data: { text: 'ok ciao' } })
    const [row] = await rows()
    expect(row).toMatchObject({ status: 'done', credits: 2, task: 'email', model: 'finto' })
    expect(JSON.stringify(row)).not.toContain('ciao')
    expect((await aiRoomFor(ctx.accountId)).used).toBe(2)
  })

  test('rifiuto, risposta non valida, troncata o errore non consumano crediti', async () => {
    for (const marker of ['[[rifiuta]]', '[[non valida]]', '[[troncata]]', '[[errore]]', '[[occupato]]']) {
      const r = await job(marker)
      expect(r.ok).toBe(false)
    }
    expect((await aiRoomFor(ctx.accountId)).used).toBe(0)
    expect((await rows()).every(r => r.status === 'failed' && r.credits === 0)).toBe(true)
  })

  test('una proposta rifiutata dai controlli del CRM restituisce i crediti', async () => {
    const r = await job('ciao', 1, () => 'Campo non valido')
    expect(r).toMatchObject({ ok: false, error: 'Campo non valido' })
    expect((await aiRoomFor(ctx.accountId)).used).toBe(0)
  })

  test('richieste in parallelo non superano il tetto', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => job('x', 30)))
    expect(results.filter(r => r.ok)).toHaveLength(3)
    expect((await aiRoomFor(ctx.accountId)).used).toBe(90)
    const over = results.find(r => !r.ok)
    if (over && !over.ok) expect(over.error).toContain('te ne restano 10')
  })

  test('a crediti finiti il messaggio dice quando tornano', async () => {
    await job('x', 100)
    const r = await job('x')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/Tornano il 1° /)
  })

  test('il mese nuovo riparte da zero', async () => {
    await job('x', 100)
    await adminDb.update(aiUsage).set({ createdAt: new Date(Date.now() - 40 * 86_400_000) }).where(eq(aiUsage.accountId, ctx.accountId))
    expect((await aiRoomFor(ctx.accountId)).used).toBe(0)
  })

  test('l’aiuto non consuma crediti, anche sul Base, ma ha un tetto di domande al mese', async () => {
    await adminDb.update(subscriptions).set({ planKey: 'base', status: 'active' }).where(eq(subscriptions.accountId, ctx.accountId))
    const help = () => runAiTask(ctx, { task: 'help', credits: creditsFor('help'), proposesChanges: false, request: { system: 's', input: 'come esporto?', schema, fake: () => ({ text: 'così' }) } })
    expect((await help()).ok).toBe(true)
    await adminDb.insert(aiUsage).values(Array.from({ length: HELP_MONTHLY_CAP - 1 }, () => ({ accountId: ctx.accountId, task: 'help' as const, credits: 0, status: 'done' as const })))
    const r = await help()
    expect(r).toMatchObject({ ok: false, code: 'limit_reached' })
  })

  test('assistente spento dal titolare e sola lettura', async () => {
    await adminDb.update(accounts).set({ ai: { enabled: false } }).where(eq(accounts.id, ctx.accountId))
    expect(await job('x')).toMatchObject({ ok: false, code: 'forbidden' })
    await adminDb.update(accounts).set({ ai: {} }).where(eq(accounts.id, ctx.accountId))
    await adminDb.update(subscriptions).set({ status: 'read_only' }).where(eq(subscriptions.accountId, ctx.accountId))
    const r = await runAiTask(ctx, { task: 'tidy', credits: 1, proposesChanges: true, request: { system: 's', input: 'x', schema, fake: () => ({ text: 'y' }) } })
    expect(r).toMatchObject({ ok: false, code: 'forbidden' })
  })

  test('il costo stimato segue il prezzo del modello', () => {
    expect(costMicroUsd({ model: 'claude-opus-5-5', inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBe(14000)
    expect(costMicroUsd({ model: 'finto', inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBe(0)
  })

  test('avviso al titolare all’80% dei crediti IA', async () => {
    await job('x', 85)
    await warnLimits(new Date())
    const n = await adminDb.select().from(notifications).where(eq(notifications.accountId, ctx.accountId))
    expect(n.map(x => x.title)).toContain('Sei all’80% del limite di crediti IA del mese del piano Pro')
  })
})
