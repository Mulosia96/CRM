'use server'

import { revalidatePath } from 'next/cache'
import { type ActionResult } from '@/lib/action-result'
import { getAppContext } from '@/lib/context'
import { addMember, changeMemberRoleFor, removeMemberFor, type MemberCtx, type MemberRole } from './service'

async function memberCtx(): Promise<MemberCtx> {
  const ctx = await getAppContext()
  return { userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }
}

export async function inviteMember(email: string, role: MemberRole): Promise<ActionResult<null>> {
  const result = await addMember(await memberCtx(), email, role)
  revalidatePath('/impostazioni/utenti')
  return result
}

export async function changeMemberRole(userId: string, role: MemberRole): Promise<ActionResult<null>> {
  const result = await changeMemberRoleFor(await memberCtx(), userId, role)
  revalidatePath('/impostazioni/utenti')
  return result
}

export async function removeMember(userId: string): Promise<ActionResult<null>> {
  const result = await removeMemberFor(await memberCtx(), userId)
  revalidatePath('/impostazioni/utenti')
  return result
}
