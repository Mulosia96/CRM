import { grantFor } from '@/features/members/permissions'
import { beforeEach, describe, expect, test } from 'vitest'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withUserDb } from '@/db/client'
import { loyaltyLedger, orders } from '@/db/schema'
import { createContactFor } from '@/features/contacts/service'
import { currentConsents } from '@/features/gdpr/consents'
import { getProgram, saveProgramFor } from '@/features/loyalty/program'
import { DEFAULT_PROGRAM } from '@/features/loyalty/rules'
import {
  adjustPointsFor,
  birthdayGiftTx,
  cardStatus,
  createRewardFor,
  enrollTx,
  redeemTx,
  setBirthdayTx,
} from '@/features/loyalty/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb, memberWithRole } from './helpers'

let ctx: ServiceCtx
let anna: string

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: grantFor('titolare') }
  const c = await createContactFor(ctx, { firstName: 'Anna', phone: '3451234567' })
  if (!c.ok) throw new Error('setup')
  anna = c.data.id
})

const tx = <T>(fn: (t: Parameters<Parameters<typeof withUserDb>[1]>[0]) => Promise<T>) => withUserDb(ctx.userId, fn)
const status = () => tx(t => cardStatus(t, ctx.accountId, anna))

async function enroll(points = 0) {
  await tx(t => enrollTx(t, ctx, anna, 'cassa', { consentSource: 'Raccolto di persona' }))
  if (points) await adjustPointsFor(ctx, anna, points, 'Saldo iniziale di prova')
}

async function reward(name = 'Bibita', cost = 15) {
  const r = await createRewardFor(ctx, { name, cost })
  if (!r.ok) throw new Error(r.error)
  return r.data.id
}

describe('cards and balance', () => {
  test('enrolling records the loyalty consent and is idempotent', async () => {
    expect(await tx(t => enrollTx(t, ctx, anna, 'cassa', { consentSource: 'Raccolto di persona' }))).toBe('enrolled')
    expect(await tx(t => enrollTx(t, ctx, anna, 'cassa'))).toBe('already')
    expect((await tx(t => currentConsents(t, ctx.accountId, anna))).loyalty_profiling.status).toBe('granted')
    expect((await status()).enrolled).toBe(true)
  })

  test('balance is the sum of the ledger', async () => {
    await enroll(30)
    await adjustPointsFor(ctx, anna, -5, 'Correzione')
    expect((await status()).points).toBe(25)
  })

  test('ledger rows cannot be updated or deleted by members', async () => {
    await enroll(30)
    await tx(t => t.update(loyaltyLedger).set({ delta: 999 })).catch(() => undefined)
    await tx(t => t.delete(loyaltyLedger)).catch(() => undefined)
    expect((await adminDb.select().from(loyaltyLedger)).map(r => r.delta)).toEqual([30])
  })
})

describe('redemptions', () => {
  test('redeem refuses when balance is too low', async () => {
    await enroll(10)
    const rid = await reward()
    expect(await tx(t => redeemTx(t, ctx, anna, rid))).toMatchObject({ ok: false, code: 'conflict' })
    expect((await status()).points).toBe(10)
  })

  test('redeem works and lowers the balance', async () => {
    await enroll(20)
    const rid = await reward()
    expect(await tx(t => redeemTx(t, ctx, anna, rid))).toMatchObject({ ok: true, data: { points: 5 } })
    expect((await status()).points).toBe(5)
  })

  test('pending points cannot be spent', async () => {
    await enroll()
    await adminDb.insert(orders).values({ accountId: ctx.accountId, contactId: anna, channel: 'sito', status: 'pending', totalCents: 5000, paidCents: 5000, pointsExpected: 50 })
    const rid = await reward()
    expect((await status()).pendingPoints).toBe(50)
    expect(await tx(t => redeemTx(t, ctx, anna, rid))).toMatchObject({ ok: false, code: 'conflict' })
  })

  test('two parallel redemptions never go below zero', async () => {
    await enroll(20)
    const rid = await reward()
    const results = await Promise.all([tx(t => redeemTx(t, ctx, anna, rid)), tx(t => redeemTx(t, ctx, anna, rid))])
    expect(results.filter(r => r.ok)).toHaveLength(1)
    expect((await status()).points).toBe(5)
  })

  test('a person without a card cannot redeem', async () => {
    const rid = await reward()
    expect(await tx(t => redeemTx(t, ctx, anna, rid))).toMatchObject({ ok: false })
  })

  test('affordable rewards are flagged', async () => {
    await enroll(20)
    await reward('Bibita', 15)
    await reward('Pizza', 60)
    expect((await status()).rewards.map(r => [r.name, r.affordable])).toEqual([
      ['Bibita', true],
      ['Pizza', false],
    ])
  })
})

describe('birthday', () => {
  test('birthday can be set once; owner can correct it with force', async () => {
    await enroll()
    expect(await tx(t => setBirthdayTx(t, ctx, anna, { day: 14, month: 10 }))).toMatchObject({ ok: true })
    expect(await tx(t => setBirthdayTx(t, ctx, anna, { day: 15, month: 10 }))).toMatchObject({ ok: false, code: 'conflict' })
    expect(await tx(t => setBirthdayTx(t, ctx, anna, { day: 15, month: 10 }, true))).toMatchObject({ ok: true })
    expect((await status()).birthday).toEqual({ day: 15, month: 10 })
  })

  test('an impossible date is refused', async () => {
    await enroll()
    expect(await tx(t => setBirthdayTx(t, ctx, anna, { day: 31, month: 4 }))).toMatchObject({ ok: false, code: 'invalid' })
  })

  test('birthday gift once per year', async () => {
    await enroll()
    const rid = await reward('Margherita', 60)
    await saveProgramFor(ctx, { ...DEFAULT_PROGRAM, birthday: { rewardId: rid, minDaysSinceSet: 0 } })
    const now = new Date()
    const month = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', month: 'numeric' }).format(now))
    await tx(t => setBirthdayTx(t, ctx, anna, { day: 1, month }))
    expect(await tx(t => birthdayGiftTx(t, ctx, anna))).toMatchObject({ ok: true })
    expect(await tx(t => birthdayGiftTx(t, ctx, anna))).toMatchObject({ ok: false, code: 'conflict' })
    expect((await status()).birthdayState.state).toBe('used')
  })
})

describe('adjustments and program', () => {
  test('adjust requires a note and the owner', async () => {
    await enroll()
    expect(await adjustPointsFor(ctx, anna, 10, '  ')).toMatchObject({ ok: false, code: 'invalid' })
    const c = await createTestUser()
    await memberWithRole(ctx.accountId, c.userId, 'collaboratore')
    expect(await adjustPointsFor({ userId: c.userId, accountId: ctx.accountId, role: grantFor('collaboratore') }, anna, 10, 'regalo')).toMatchObject({
      ok: false,
      code: 'forbidden',
    })
  })

  test('an adjustment cannot make the balance negative', async () => {
    await enroll(5)
    expect(await adjustPointsFor(ctx, anna, -10, 'troppo')).toMatchObject({ ok: false, code: 'conflict' })
  })

  test('program falls back to the default when not saved', async () => {
    expect(await tx(t => getProgram(t, ctx.accountId))).toEqual(DEFAULT_PROGRAM)
  })

  test('saveProgram rejects decreasing level thresholds', async () => {
    const bad = { ...DEFAULT_PROGRAM, levels: { ...DEFAULT_PROGRAM.levels, fedele: { minOrders: 3, minSpentCents: 30000 } } }
    expect(await saveProgramFor(ctx, bad)).toMatchObject({ ok: false, code: 'invalid' })
  })

  test('saveProgram accepts and returns the Scrok rules', async () => {
    const scrok = { ...DEFAULT_PROGRAM, welcomeBonus: 10, multipliers: [{ weekday: 3 as const, factor: 2 }] }
    expect(await saveProgramFor(ctx, scrok)).toMatchObject({ ok: true })
    expect(await tx(t => getProgram(t, ctx.accountId))).toEqual(scrok)
  })

  test('cardStatus level counts completed orders of the last 12 months only', async () => {
    await enroll()
    const base = { accountId: ctx.accountId, contactId: anna, channel: 'banco' as const, totalCents: 1000, paidCents: 1000 }
    await adminDb.insert(orders).values([
      { ...base, status: 'completed', orderedAt: sql`now() - interval '2 months'` as unknown as Date },
      { ...base, status: 'completed', orderedAt: sql`now() - interval '13 months'` as unknown as Date },
      { ...base, status: 'cancelled', orderedAt: new Date() },
    ])
    const s = await status()
    expect(s).toMatchObject({ orders12m: 1, spentCents12m: 1000, level: 'nuovo' })
  })
})

