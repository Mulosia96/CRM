'use server'

import { revalidatePath } from 'next/cache'
import { currentServiceCtx } from '@/lib/service-ctx'
import type { ActionResult } from '@/lib/action-result'
import { saveStageRulesFor } from './service'
import type { StageRules } from './stages'

export async function saveStageRules(rules: StageRules): Promise<ActionResult<StageRules>> {
  const r = await saveStageRulesFor(await currentServiceCtx(), rules)
  if (r.ok) revalidatePath('/contatti/fasi')
  return r
}
