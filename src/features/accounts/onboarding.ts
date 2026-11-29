import 'server-only'
import type { LegalDocKey } from '@/db/schema'
import { recordAcceptancesTx } from '@/features/legal/acceptance'
import { grantFor } from '@/features/members/permissions'
import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb } from '@/db/client'
import { accounts } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { modulesFromOnboarding, type OnboardingAnswers } from './modules'

// Not a server action: takes a userId, so it must only be called with a verified user.
const onboardingInput = z.object({
  businessName: z.string().trim().min(1, 'Scrivi il nome della tua attività').max(120),
  businessType: z.string().trim().max(80),
  sellsTo: z.enum(['people', 'companies', 'both']),
  wantsLoyalty: z.boolean(),
})

/** Creates the account (caller becomes owner), stores the answers and the parts switched on. */
export async function createOnboardedAccount(
  userId: string,
  answers: OnboardingAnswers,
  legal: { docs: LegalDocKey[]; at: Date } | null = null,
): Promise<ActionResult<{ accountId: string }>> {
  const parsed = onboardingInput.safeParse(answers)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  const a = parsed.data
  const accountId = await withUserDb(userId, async tx => {
    const [row] = await tx.execute<{ id: string }>(sql`select public.create_account_with_owner(${a.businessName}) as id`)
    await tx
      .update(accounts)
      .set({ businessType: a.businessType || null, sellsTo: a.sellsTo, modules: modulesFromOnboarding(a) })
      .where(eq(accounts.id, row.id))
    // The terms accepted at sign up belong to this account; without them the owner accepts at the first entry.
    if (legal) await recordAcceptancesTx(tx, { userId, accountId: row.id, role: grantFor('titolare') }, legal.docs, legal.at)
    return row.id
  })
  return ok({ accountId })
}

