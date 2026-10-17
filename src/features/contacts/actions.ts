'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import type { DuplicateMatch } from './duplicates'
import type { ContactInput } from './schema'
import { createContactFor, updateContactFor } from './service'

export async function createContact(input: ContactInput): Promise<ActionResult<{ id: string; duplicates: DuplicateMatch[] }>> {
  const result = await createContactFor(await currentServiceCtx(), input)
  if (result.ok) revalidatePath('/contatti')
  return result
}

export async function updateContact(id: string, input: ContactInput): Promise<ActionResult<{ id: string }>> {
  const result = await updateContactFor(await currentServiceCtx(), id, input)
  if (result.ok) revalidatePath(`/contatti/${id}`)
  return result
}
