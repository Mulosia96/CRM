import 'server-only'
import { and, count, eq, gte, inArray, sql, sum } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { aiUsage, subscriptions, type AiTask } from '@/db/schema'
import { planOf } from '@/features/billing/limits'
import { romeMonthStart } from '@/features/billing/usage'
import { fail, type ActionResult } from '@/lib/action-result'
import { romeDay } from '@/lib/rome-time'
import type { AiUse } from './provider'

// AI credits (plan tappa 9, Task 3): each request books its credits before it runs, under a lock of the account, so
// two requests at once never go over the limit; a request that gives nothing gives its credits back.

/** Credits of the month during the free trial of Pro. */
export const TRIAL_AI_CREDITS = 100
/** Questions to the help chat per account and month, on every plan. They cost no credits. */
export const HELP_MONTHLY_CAP = 100

/** How many credits a request costs; `size` is the number of rows or contacts for the mass jobs. */
export function creditsFor(task: AiTask, size = 1): number {
  switch (task) {
    case 'help':
      return 0
    case 'segments':
      return 3
    case 'tidy':
    case 'fill':
      return Math.max(1, Math.ceil(size / 50))
    case 'duplicates':
      return Math.max(1, Math.ceil(size / 20))
    default:
      return 1
  }
}

/** Dollars per million tokens: input, output, cache read, cache write (5 minutes). */
const PRICES: Record<string, [number, number, number, number]> = {
  'claude-opus-5-5': [4, 20, 0.2, 5],
  'claude-sonnet-5-5': [2, 10, 0.1, 2.5],
  'claude-haiku-5-5': [0.1, 0.5, 0.01, 0.125],
}

/** Estimated cost in millionths of a dollar (a model without a price counts as Opus). */
export function costMicroUsd(u: AiUse): number {
  const [i, o, r, w] = PRICES[u.model] ?? Object.entries(PRICES).find(([k]) => u.model.startsWith(k))?.[1] ?? (u.model === 'finto' ? [0, 0, 0, 0] : PRICES['claude-opus-5-5'])
  return Math.round(u.inputTokens * i + u.outputTokens * o + u.cacheReadTokens * r + u.cacheWriteTokens * w)
}

export type AiRoom = {
  /** Credits of the month (null = no limit; 0 = no assistant in the plan). */
  limit: number | null
  used: number
  left: number | null
  helpUsed: number
  helpLeft: number
  /** First day of the next month, for "Tornano il 1° dicembre". */
  renewsOn: string
}

async function limitOf(accountId: string): Promise<number | null> {
  const p = await planOf(accountId)
  const limit = p ? (p.limits.aiCredits === undefined ? (p.limits.automations ? 300 : 0) : p.limits.aiCredits) : 0
  const [s] = await adminDb.select({ status: subscriptions.status }).from(subscriptions).where(eq(subscriptions.accountId, accountId))
  if (s?.status === 'trialing' && limit !== 0) return limit === null ? TRIAL_AI_CREDITS : Math.min(limit, TRIAL_AI_CREDITS)
  return limit
}

type Db = Pick<typeof adminDb, 'select'>

async function usedOf(db: Db, accountId: string, now: Date) {
  const since = romeMonthStart(now)
  const [[c], [h]] = await Promise.all([
    db
      .select({ n: sum(aiUsage.credits) })
      .from(aiUsage)
      .where(and(eq(aiUsage.accountId, accountId), inArray(aiUsage.status, ['reserved', 'done']), gte(aiUsage.createdAt, since))),
    db
      .select({ n: count() })
      .from(aiUsage)
      .where(and(eq(aiUsage.accountId, accountId), eq(aiUsage.task, 'help'), inArray(aiUsage.status, ['reserved', 'done']), gte(aiUsage.createdAt, since))),
  ])
  return { credits: Number(c?.n ?? 0), help: h?.n ?? 0 }
}

function nextMonth(now: Date): string {
  const [y, m] = romeDay(now).split('-').map(Number)
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
}

export async function aiRoomFor(accountId: string, now = new Date()): Promise<AiRoom> {
  const [limit, used] = await Promise.all([limitOf(accountId), usedOf(adminDb, accountId, now)])
  return {
    limit,
    used: used.credits,
    left: limit === null ? null : Math.max(0, limit - used.credits),
    helpUsed: used.help,
    helpLeft: Math.max(0, HELP_MONTHLY_CAP - used.help),
    renewsOn: nextMonth(now),
  }
}

const dayText = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }).replace(/^1 /, '1° ')

export function creditsMessage(room: AiRoom, owner: boolean): string {
  return `Hai usato tutti i crediti IA di questo mese. Tornano il ${dayText(room.renewsOn)}.${owner ? ' Per averne di più scrivi all’assistenza.' : ''}`
}

export const AI_PRO_MESSAGE = 'L’assistente IA è nel piano Pro.'

/** Books the credits of a request; the id goes to finishUse or releaseUse. */
export async function reserveCredits(
  accountId: string,
  userId: string | null,
  task: AiTask,
  credits: number,
  owner: boolean,
  now = new Date(),
): Promise<ActionResult<{ id: string }>> {
  const limit = await limitOf(accountId)
  if (task !== 'help' && limit === 0) return fail(AI_PRO_MESSAGE, 'limit_reached')
  return adminDb.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'ai:' + accountId}, 0))`)
    const used = await usedOf(tx, accountId, now)
    if (task === 'help') {
      if (used.help >= HELP_MONTHLY_CAP)
        return fail(`Questo mese l’aiuto ha già risposto a ${HELP_MONTHLY_CAP} domande: cerca nella guida o scrivi all’assistenza.`, 'limit_reached')
    } else if (limit !== null && used.credits + credits > limit) {
      const room: AiRoom = { limit, used: used.credits, left: Math.max(0, limit - used.credits), helpUsed: used.help, helpLeft: 0, renewsOn: nextMonth(now) }
      return fail(
        room.left && room.left > 0 ? `Questa richiesta usa ${credits} crediti IA e te ne restano ${room.left} questo mese: prova con meno dati.` : creditsMessage(room, owner),
        'limit_reached',
      )
    }
    const [row] = await tx.insert(aiUsage).values({ accountId, userId, task, credits, createdAt: now }).returning({ id: aiUsage.id })
    return { ok: true as const, data: { id: row.id } }
  })
}

export async function finishUse(id: string, use: AiUse): Promise<void> {
  await adminDb
    .update(aiUsage)
    .set({
      status: 'done',
      model: use.model,
      inputTokens: use.inputTokens,
      outputTokens: use.outputTokens,
      cacheReadTokens: use.cacheReadTokens,
      cacheWriteTokens: use.cacheWriteTokens,
      costMicroUsd: costMicroUsd(use),
    })
    .where(eq(aiUsage.id, id))
}

/** A request that gave nothing usable: its credits come back (the real cost, when there was one, is still recorded). */
export async function releaseUse(id: string, use?: AiUse): Promise<void> {
  await adminDb
    .update(aiUsage)
    .set({
      status: 'failed',
      credits: 0,
      ...(use && {
        model: use.model,
        inputTokens: use.inputTokens,
        outputTokens: use.outputTokens,
        cacheReadTokens: use.cacheReadTokens,
        cacheWriteTokens: use.cacheWriteTokens,
        costMicroUsd: costMicroUsd(use),
      }),
    })
    .where(eq(aiUsage.id, id))
}

/** AI credits and real cost of the Rome month, for many accounts at once (failed requests count only in the cost). */
export async function aiUsageOfMany(accountIds: string[], now = new Date()): Promise<Map<string, { credits: number; cost: number }>> {
  const out = new Map<string, { credits: number; cost: number }>()
  if (accountIds.length === 0) return out
  const rows = await adminDb
    .select({ id: aiUsage.accountId, credits: sum(aiUsage.credits), cost: sum(aiUsage.costMicroUsd) })
    .from(aiUsage)
    .where(and(inArray(aiUsage.accountId, accountIds), gte(aiUsage.createdAt, romeMonthStart(now))))
    .groupBy(aiUsage.accountId)
  for (const r of rows) out.set(r.id, { credits: Number(r.credits ?? 0), cost: Number(r.cost ?? 0) })
  return out
}
