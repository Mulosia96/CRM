'use server'

import { revalidatePath } from 'next/cache'
import { type ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import type { PermissionSet } from './permissions'
import { createRoleFor, deleteRoleFor, setMemberRoleFor, updateRoleFor } from './roles'
import { addMember, removeMemberFor } from './service'

function refresh() {
  revalidatePath('/', 'layout')
}

export async function inviteMember(email: string, roleId: string): Promise<ActionResult<null>> {
  const result = await addMember(await currentServiceCtx(), email, roleId)
  refresh()
  return result
}

export async function changeMemberRole(userId: string, roleId: string): Promise<ActionResult<null>> {
  const result = await setMemberRoleFor(await currentServiceCtx(), userId, roleId)
  refresh()
  return result
}

export async function removeMember(userId: string): Promise<ActionResult<null>> {
  const result = await removeMemberFor(await currentServiceCtx(), userId)
  refresh()
  return result
}

export async function createRole(input: { name: string; permissions: PermissionSet; from?: string }): Promise<ActionResult<{ id: string }>> {
  const result = await createRoleFor(await currentServiceCtx(), input)
  refresh()
  return result
}

export async function updateRole(id: string, input: { name: string; permissions: PermissionSet }): Promise<ActionResult<null>> {
  const result = await updateRoleFor(await currentServiceCtx(), id, input)
  refresh()
  return result
}

export async function deleteRole(id: string): Promise<ActionResult<null>> {
  const result = await deleteRoleFor(await currentServiceCtx(), id)
  refresh()
  return result
}
