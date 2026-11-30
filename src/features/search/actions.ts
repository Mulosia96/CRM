'use server'

import { withUserDb } from '@/db/client'
import { ok, type ActionResult } from '@/lib/action-result'
import { getAppContext } from '@/lib/context'
import { searchGuide } from '@/features/guide/read'
import type { GuideHit } from '@/features/guide/search'
import { assistantStateFor } from '@/features/ai/state'
import { matchActions, APP_ACTIONS, type AppAction } from './actions-registry'
import { searchAll, type SearchResult } from './search'

export type GlobalSearchResult = { actions: Pick<AppAction, 'id' | 'label' | 'href' | 'theme'>[]; results: SearchResult[]; guide: GuideHit[] }

export async function globalSearch(q: string): Promise<ActionResult<GlobalSearchResult>> {
  const ctx = await getAppContext()
  const aiOn = (await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })).show
  const actions = matchActions(q, ctx.account.modules, ctx.role, APP_ACTIONS, aiOn).map(({ id, label, href, theme }) => ({ id, label, href, theme }))
  const [results, guide] = await Promise.all([
    withUserDb(ctx.userId, tx => searchAll(tx, ctx.account.id, q, ctx.role, ctx.account.modules)),
    // Questions ("come esporto…") find the guide; a name or an email finds nothing there.
    searchGuide(q, 3),
  ])
  return ok({ actions, results, guide })
}
