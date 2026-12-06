import 'server-only'
import { and, eq, gte, isNotNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { asMailRole, withUserDb, type Tx } from '@/db/client'
import { emailMessages, emailSettings, type Audience } from '@/db/schema'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { resolveAudience, type AudienceResult } from './audience'
import { adviseSendTime, type ClickCell, type SendAdvice } from './best-time'

// Nuova campagna in 5 passi (plan tappa 11, Task 2): the numbers the steps show while the person chooses.

const ids = z.array(z.string().uuid()).max(50)
const audienceSchema = z.object({ lists: ids, segments: ids, excludeLists: ids, excludeSegments: ids, skipOverAdvice: z.boolean().optional() })

export type AudienceCount = { recipients: number; excluded: AudienceResult['excluded'] }

/**
 * Step 2: how many receive the campaign with the lists and segments chosen now (not saved yet), and who is left
 * out and why. Counted as the worker counts (crm_mail), like the summary: only numbers reach the page.
 */
export async function countAudienceFor(ctx: ServiceCtx, audience: Audience, now = new Date()): Promise<ActionResult<AudienceCount>> {
  const denied = requirePermission(ctx, 'campaigns', 'view')
  if (denied) return denied
  const a = audienceSchema.safeParse(audience)
  if (!a.success) return fail('Pubblico non valido', 'invalid')
  if (a.data.lists.length + a.data.segments.length === 0) {
    return ok({
      recipients: 0,
      excluded: { noEmail: 0, noConsent: 0, unsubscribed: 0, blocked: 0, inTrash: 0, excludedByRule: 0, sameEmail: 0, overAdvice: 0 },
    })
  }
  const r = await withUserDb(ctx.userId, tx => asMailRole(tx, ctx.accountId, () => resolveAudience(tx, ctx.accountId, a.data, now)))
  return ok({ recipients: r.recipients.length, excluded: r.excluded })
}

/** Clicks of the last 6 months by day of the week and hour, Rome time. */
export async function clickCells(tx: Tx, accountId: string, now = new Date()): Promise<ClickCell[]> {
  const since = new Date(now.getTime() - 183 * 86_400_000)
  const local = sql`(${emailMessages.firstClickAt} at time zone 'Europe/Rome')`
  const rows = await tx
    .select({ dow: sql<number>`extract(dow from ${local})::int`, hour: sql<number>`extract(hour from ${local})::int`, clicks: sql<number>`count(*)::int` })
    .from(emailMessages)
    .where(and(eq(emailMessages.accountId, accountId), isNotNull(emailMessages.firstClickAt), gte(emailMessages.firstClickAt, since)))
    .groupBy(sql`1`, sql`2`)
  return rows
}

/** Step 4: the advised day and time for this business. */
export async function sendAdviceFor(tx: Tx, accountId: string, now = new Date()): Promise<SendAdvice & { window: { from: number; to: number } }> {
  const [s] = await tx.select({ from: emailSettings.sendFromHour, to: emailSettings.sendToHour }).from(emailSettings).where(eq(emailSettings.accountId, accountId))
  const window = { from: s?.from ?? 8, to: s?.to ?? 21 }
  return { ...adviseSendTime(await clickCells(tx, accountId, now), window, now), window }
}
