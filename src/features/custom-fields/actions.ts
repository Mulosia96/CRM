'use server'

import { revalidatePath } from 'next/cache'
import type { CustomObjectType } from '@/db/schema'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { createCustomFieldFor, deleteCustomFieldFor, updateCustomFieldFor } from './service'
import type { CustomFieldType } from './validate'

export async function createCustomField(f: {
  objectType: CustomObjectType
  label: string
  type: CustomFieldType
  options: string[]
}): Promise<ActionResult<{ id: string; key: string }>> {
  const r = await createCustomFieldFor(await currentServiceCtx(), f)
  revalidatePath('/', 'layout')
  return r
}

export async function updateCustomField(id: string, f: { label: string; options: string[] }): Promise<ActionResult<null>> {
  const r = await updateCustomFieldFor(await currentServiceCtx(), id, f)
  revalidatePath('/', 'layout')
  return r
}

export async function deleteCustomField(id: string): Promise<ActionResult<{ key: string; objectType: CustomObjectType }>> {
  const r = await deleteCustomFieldFor(await currentServiceCtx(), id)
  revalidatePath('/', 'layout')
  return r
}
