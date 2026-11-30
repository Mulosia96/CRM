import { beforeEach, describe, expect, test, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { aiUsage, auditLog, segments } from '@/db/schema'
import * as provider from '@/features/ai/provider'
import { proposeSegmentsFor, saveProposedSegmentsFor } from '@/features/ai/tasks/segments'
import { createContactFor } from '@/features/contacts/service'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
  for (const [firstName, email] of [['Anna', 'anna@example.com'], ['Bruno', 'bruno@example.com']]) {
    const r = await createContactFor(ctx, { firstName, email, consentEmail: { source: 'Modulo in negozio' } })
    if (!r.ok) throw new Error(r.error)
  }
})

describe('gruppi proposti', () => {
  test('solo gruppi validi e non vuoti, contati con il ruolo; niente nomi o email all’IA', async () => {
    const spy = vi.spyOn(provider, 'askStructured')
    const r = await proposeSegmentsFor(ctx)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    // The fake proposes 6 groups: one invalid field, one not JSON, and groups on orders and points that are empty here.
    expect(r.data).toHaveLength(1)
    expect(r.data[0]).toMatchObject({ name: 'Con il consenso alle email', count: 2 })
    expect(r.data[0].summary).toContain('Consenso email promozionali')
    expect(spy).toHaveBeenCalledOnce()
    const sent = JSON.stringify(spy.mock.calls)
    expect(sent).not.toContain('Anna')
    expect(sent).not.toContain('anna@example.com')
    expect(await adminDb.select().from(segments)).toHaveLength(0)
    spy.mockRestore()
  })

  test('chi non vede gli ordini non riceve gruppi sugli ordini', async () => {
    const r = await proposeSegmentsFor({ ...ctx, role: grantFor('marketing') })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.data.every(g => !JSON.stringify(g.definition).includes('orders.'))).toBe(true)
  })

  test('salvataggio dei gruppi scelti come segmenti dinamici, con il registro', async () => {
    const r = await proposeSegmentsFor(ctx)
    if (!r.ok) throw new Error(r.error)
    const s = await saveProposedSegmentsFor(ctx, r.data.map(g => ({ name: g.name, definition: g.definition })))
    expect(s.ok).toBe(true)
    const rows = await adminDb.select().from(segments).where(eq(segments.accountId, ctx.accountId))
    expect(rows).toMatchObject([{ kind: 'dynamic', name: 'Con il consenso alle email' }])
    expect((await adminDb.select().from(auditLog).where(eq(auditLog.accountId, ctx.accountId))).some(a => a.action === 'ai_segments_saved')).toBe(true)
  })

  test('un filtro non valido non si salva', async () => {
    const s = await saveProposedSegmentsFor(ctx, [{ name: 'X', definition: { match: 'all', conditions: [{ field: 'campo_inventato', op: 'eq', value: 1 }] } }])
    expect(s.ok).toBe(false)
    expect(await adminDb.select().from(segments)).toHaveLength(0)
  })

  test('chi non può modificare i segmenti non chiede proposte', async () => {
    const r = await proposeSegmentsFor({ ...ctx, role: grantFor('cassa') })
    expect(r).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await adminDb.select().from(aiUsage)).toHaveLength(0)
  })
})
