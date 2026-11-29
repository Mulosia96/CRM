import 'server-only'
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { supportGrants } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { requireOwner } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'

// The owner lets the support in for 24 hours and can take the access back before (plan tappa 8, Task 8).

export const SUPPORT_HOURS = 24

/** The access running now in the account, if any (every member sees it: the band tells them). */
export async function activeSupportGrant(tx: Tx, accountId: string): Promise<{ id: string; expiresAt: Date } | null> {
  const [g] = await tx
    .select({ id: supportGrants.id, expiresAt: supportGrants.expiresAt })
    .from(supportGrants)
    .where(and(eq(supportGrants.accountId, accountId), isNull(supportGrants.revokedAt), gt(supportGrants.expiresAt, sql`now()`)))
    .orderBy(desc(supportGrants.expiresAt))
    .limit(1)
  return g ?? null
}

export async function grantSupportFor(ctx: ServiceCtx, hours = SUPPORT_HOURS, now = new Date()): Promise<ActionResult<{ expiresAt: Date }>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const running = await activeSupportGrant(tx, ctx.accountId)
    const expiresAt = new Date(now.getTime() + hours * 3_600_000)
    if (running) {
      await tx.update(supportGrants).set({ expiresAt }).where(eq(supportGrants.id, running.id))
    } else {
      await tx.insert(supportGrants).values({ accountId: ctx.accountId, grantedBy: ctx.userId, expiresAt })
    }
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'support_access_granted', details: { until: expiresAt.toISOString() } })
    return ok({ expiresAt })
  })
}

export async function revokeSupportFor(ctx: ServiceCtx): Promise<ActionResult<null>> {
  const denied = requireOwner(ctx)
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const rows = await tx
      .update(supportGrants)
      .set({ revokedAt: new Date() })
      .where(and(eq(supportGrants.accountId, ctx.accountId), isNull(supportGrants.revokedAt), gt(supportGrants.expiresAt, sql`now()`)))
      .returning({ id: supportGrants.id })
    if (rows.length === 0) return fail('L’assistenza non ha un accesso aperto', 'conflict')
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'support_access_revoked' })
    return ok(null)
  })
}
