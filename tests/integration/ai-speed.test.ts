import { beforeAll, describe, expect, test } from 'vitest'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { proposeFillFor, tidyListFor } from '@/features/ai/tasks/contacts'
import { findDuplicatesFor } from '@/features/ai/tasks/duplicates'
import { proposeSegmentsFor } from '@/features/ai/tasks/segments'
import { grantFor } from '@/features/members/permissions'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

// Speed with the fake AI (plan tappa 9, Task 14 Step 1): previews of 500 lines and 200 contacts under 1 second,
// the numbers for the proposed groups on 25.000 people under 2 seconds. The real AI adds its own time on top.

let ctx: ServiceCtx

beforeAll(async () => {
  await resetDb()
  const userId = (await createTestUser()).userId
  ctx = { userId, accountId: (await createTestAccount(userId)).accountId, role: grantFor('titolare') }
  await adminDb.execute(sql`
    insert into public.contacts (account_id, first_name, last_name, phone, address, created_at)
    select ${ctx.accountId}, 'nome' || g, 'COGNOME' || (g % 5000), '+39345' || lpad((g % 20000)::text, 7, '0'),
      jsonb_build_object('city', 'milano', 'province', (array['MI','RM','CA','TO'])[1 + g % 4]), now() - (g % 700 || ' days')::interval
    from generate_series(1, 25000) g`)
  await adminDb.execute(sql`
    insert into public.orders (account_id, contact_id, channel, status, total_cents, paid_cents, ordered_at, completed_at)
    select ${ctx.accountId}, c.id, 'banco', 'completed', 2500, 2500, d, d
    from public.contacts c, generate_series(1, 2) g, lateral (select now() - (random() * 500 || ' days')::interval as d) x
    where c.account_id = ${ctx.accountId}`)
  for (const t of ['contacts', 'orders']) await adminDb.execute(sql.raw(`analyze public.${t}`))
}, 180_000)

const timed = async <T>(f: () => Promise<T>) => {
  const started = performance.now()
  const r = await f()
  return { r, ms: performance.now() - started }
}

describe('velocità dell’assistente con 25.000 contatti', () => {
  test('gruppi proposti sotto 2 secondi', { timeout: 30_000 }, async () => {
    const { r, ms } = await timed(() => proposeSegmentsFor(ctx))
    expect(r.ok).toBe(true)
    expect(ms).toBeLessThan(2000)
  })

  test('elenco di 500 righe sotto 1 secondo', async () => {
    const text = Array.from({ length: 500 }, (_, i) => `Persona ${i} 345 ${String(i).padStart(7, '0')}`).join('\n')
    const { r, ms } = await timed(() => tidyListFor(ctx, text))
    expect(r.ok).toBe(true)
    expect(ms).toBeLessThan(1000)
  })

  test('200 contatti da completare sotto 1 secondo', async () => {
    const ids = (await adminDb.execute<{ id: string }>(sql`select id from public.contacts where account_id = ${ctx.accountId} limit 200`)).map(r => r.id)
    const { r, ms } = await timed(() => proposeFillFor(ctx, ids))
    expect(r.ok).toBe(true)
    expect(ms).toBeLessThan(1000)
  })

  test('doppioni sotto 2 secondi', { timeout: 30_000 }, async () => {
    const { r, ms } = await timed(() => findDuplicatesFor(ctx))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.data.checked).toBeGreaterThan(0)
    expect(ms).toBeLessThan(2000)
  })
})
