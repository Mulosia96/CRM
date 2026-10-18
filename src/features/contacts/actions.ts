'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import type { DuplicateMatch } from './duplicates'
import type { ContactInput } from './schema'
import { withUserDb } from '@/db/client'
import { ok } from '@/lib/action-result'
import { personName } from '@/lib/format'
import { mergeContactsFor } from './merge'
import { createContactFor, listContacts, updateContactFor } from './service'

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

export async function mergeContacts(keepId: string, mergeId: string): Promise<ActionResult<{ operationId: string }>> {
  const r = await mergeContactsFor(await currentServiceCtx(), keepId, mergeId)
  revalidatePath('/', 'layout')
  return r
}

/** Contact picker (e.g. "Unisci con…"): first matches by name, email or phone. */
export async function findContacts(q: string, excludeId?: string): Promise<ActionResult<{ id: string; label: string }[]>> {
  const ctx = await currentServiceCtx()
  const { rows } = await withUserDb(ctx.userId, tx => listContacts(tx, ctx.accountId, { q, page: 1, pageSize: 8 }))
  return ok(
    rows
      .filter(r => r.id !== excludeId)
      .map(r => ({ id: r.id, label: [personName(r) || 'Senza nome', r.email, r.phone].filter(Boolean).join(' · ') })),
  )
}
