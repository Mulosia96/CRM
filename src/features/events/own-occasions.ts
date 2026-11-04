import 'server-only'
import { and, asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { accountOccasions } from '@/db/schema'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'

export type OwnOccasion = { id: string; name: string; month: number; day: number }

// 29 February is allowed: in the other years it falls on the 28th (see upcomingOccasions).
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const occasionInput = z
  .object({
    name: z.string().trim().min(1, 'Dai un nome alla ricorrenza').max(100),
    month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(31),
  })
  .refine(o => o.day <= DAYS_IN_MONTH[o.month - 1], { message: 'Questo giorno non esiste in quel mese' })

export async function listOccasions(tx: Tx, accountId: string): Promise<OwnOccasion[]> {
  return tx
    .select({ id: accountOccasions.id, name: accountOccasions.name, month: accountOccasions.month, day: accountOccasions.day })
    .from(accountOccasions)
    .where(eq(accountOccasions.accountId, accountId))
    .orderBy(asc(accountOccasions.month), asc(accountOccasions.day))
}

/** A recurring date of the business (its anniversary, the patron saint of the town…), every year. */
export async function addOccasionFor(ctx: ServiceCtx, input: { name: string; month: number; day: number }): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  const o = occasionInput.safeParse(input)
  if (!o.success) return fail(o.error.issues[0].message, 'invalid')
  const [row] = await withUserDb(ctx.userId, tx =>
    tx
      .insert(accountOccasions)
      .values({ ...o.data, accountId: ctx.accountId })
      .returning({ id: accountOccasions.id }),
  )
  return ok({ id: row.id })
}

export async function deleteOccasionFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'campaigns', 'edit')
  if (denied) return denied
  await withUserDb(ctx.userId, tx => tx.delete(accountOccasions).where(and(eq(accountOccasions.accountId, ctx.accountId), eq(accountOccasions.id, id))))
  return ok(null)
}
