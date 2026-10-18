'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { recordConsentFor, type ConsentPurpose, type ConsentStatus } from './consents'
import { erasePersonFor } from './erase'
import { exportPersonFor } from './person-export'

export async function recordConsent(contactId: string, purpose: ConsentPurpose, status: ConsentStatus, source: string): Promise<ActionResult<null>> {
  const r = await recordConsentFor(await currentServiceCtx(), contactId, purpose, status, source)
  revalidatePath(`/contatti/${contactId}`)
  return r
}

export async function erasePerson(contactId: string): Promise<ActionResult<null>> {
  const r = await erasePersonFor(await currentServiceCtx(), contactId)
  revalidatePath('/contatti')
  return r
}

export async function exportPerson(contactId: string): Promise<ActionResult<{ filename: string; json: string }>> {
  return exportPersonFor(await currentServiceCtx(), contactId)
}
