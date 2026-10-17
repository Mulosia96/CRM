'use server'

import { revalidatePath } from 'next/cache'
import { fail, type ActionResult } from '@/lib/action-result'
import { checkSwitchAccount, getUserId, setAccountCookie } from '@/lib/context'

export async function switchAccount(accountId: string): Promise<ActionResult<null>> {
  const userId = await getUserId()
  if (!userId) return fail('Devi entrare di nuovo', 'forbidden')
  const result = await checkSwitchAccount(userId, accountId)
  if (!result.ok) return result
  await setAccountCookie(accountId)
  revalidatePath('/', 'layout')
  return result
}
