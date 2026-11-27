import { and, eq, inArray, sql } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { emailMessages, emailSettings } from '@/db/schema'

// How many promotional emails a person gets in a week is advice, not a limit (Simone, 2026-11-27): the summaries
// say who is over it and offer to leave them out; the queue never stops an email for it.

const WEEK_MS = 7 * 86_400_000
const CHUNK = 1000
export const DEFAULT_WEEKLY_ADVICE = 3

export async function weeklyAdviceOf(tx: Tx, accountId: string): Promise<number> {
  const [s] = await tx.select({ n: emailSettings.weeklyAdvice }).from(emailSettings).where(eq(emailSettings.accountId, accountId))
  return s?.n ?? DEFAULT_WEEKLY_ADVICE
}

/**
 * The people who already got at least the advised number of promotional emails (campaigns and automations,
 * sent, delivered or leaving) in the last 7 days, with how many.
 */
export async function overWeeklyAdvice(tx: Tx, accountId: string, contactIds: string[], now: Date): Promise<{ contactId: string; count: number }[]> {
  if (contactIds.length === 0) return []
  const advice = await weeklyAdviceOf(tx, accountId)
  const since = new Date(now.getTime() - WEEK_MS).toISOString()
  const out: { contactId: string; count: number }[] = []
  const ids = [...new Set(contactIds)]
  for (let i = 0; i < ids.length; i += CHUNK) {
    const rows = await tx
      .select({ contactId: sql<string>`${emailMessages.contactId}`, count: sql<number>`count(*)::int` })
      .from(emailMessages)
      .where(
        and(
          eq(emailMessages.accountId, accountId),
          inArray(emailMessages.contactId, ids.slice(i, i + CHUNK)),
          inArray(emailMessages.kind, ['campaign', 'automation']),
          inArray(emailMessages.status, ['sent', 'delivered', 'sending']),
          sql`coalesce(${emailMessages.sentAt}, ${emailMessages.claimedAt}) >= ${since}::timestamptz`,
        ),
      )
      .groupBy(emailMessages.contactId)
      .having(sql`count(*) >= ${advice}`)
    out.push(...rows)
  }
  return out
}
