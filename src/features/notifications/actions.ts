'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { markReadFor } from './service'

export async function markNotificationsRead(ids: string[] | 'all'): Promise<ActionResult<null>> {
  const r = await markReadFor(await currentServiceCtx(), ids)
  if (r.ok) revalidatePath('/', 'layout')
  return r
}
