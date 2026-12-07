'use server'

import { eq, sql } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { withUserDb } from '@/db/client'
import { accounts } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { checkSwitchAccount, getAppContext, getUserId, setAccountCookie } from '@/lib/context'
import { type Modules, type OnboardingAnswers } from './modules'
import { createOnboardedAccount } from './onboarding'
import { acceptedAtSignUp } from '@/features/legal/acceptance'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { requirePermission } from '@/features/members/permissions'
import { recordAudit } from '@/features/audit/record'

export async function switchAccount(accountId: string): Promise<ActionResult<null>> {
  const userId = await getUserId()
  if (!userId) return fail('Devi entrare di nuovo', 'forbidden')
  const result = await checkSwitchAccount(userId, accountId)
  if (!result.ok) return result
  await setAccountCookie(accountId)
  revalidatePath('/', 'layout')
  return result
}

export async function completeOnboarding(answers: OnboardingAnswers): Promise<ActionResult<{ accountId: string }>> {
  const userId = await getUserId()
  if (!userId) return fail('Devi entrare di nuovo', 'forbidden')
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase.auth.getUser()
  const result = await createOnboardedAccount(userId, answers, acceptedAtSignUp(data.user?.user_metadata))
  if (result.ok) {
    await setAccountCookie(result.data.accountId)
    revalidatePath('/', 'layout')
  }
  return result
}

const modulesInput = z.object({
  loyalty: z.boolean(),
  orders: z.boolean(),
  sales: z.boolean(),
  campaigns: z.boolean(),
  events: z.boolean(),
  contracts: z.boolean().default(false),
})

export async function updateModules(m: Modules): Promise<ActionResult<Modules>> {
  const ctx = await getAppContext()
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  const parsed = modulesInput.safeParse(m)
  if (!parsed.success) return fail('Dati non validi', 'invalid')
  await withUserDb(ctx.userId, async tx => {
    // Merged: `growth` is set from Simone's panel and stays as it is (tappa 17).
    await tx
      .update(accounts)
      .set({ modules: sql`${accounts.modules} || ${JSON.stringify(parsed.data)}::jsonb` })
      .where(eq(accounts.id, ctx.account.id))
    await recordAudit(tx, { accountId: ctx.account.id, actorUserId: ctx.userId, action: 'modules_changed', details: parsed.data })
  })
  revalidatePath('/', 'layout')
  return ok(parsed.data)
}
