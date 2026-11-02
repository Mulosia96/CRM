'use server'

import type { ActionResult } from '@/lib/action-result'
import { getUserId } from '@/lib/context'
import { savePreferencesFor, type Preferences } from './service'

export async function savePreferences(patch: Partial<Preferences>): Promise<ActionResult<null>> {
  const userId = await getUserId()
  if (!userId) return { ok: false, error: 'Accedi di nuovo', code: 'forbidden' }
  return savePreferencesFor({ userId }, patch)
}
