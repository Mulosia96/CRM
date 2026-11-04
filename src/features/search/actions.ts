'use server'

import { withUserDb } from '@/db/client'
import { ok, type ActionResult } from '@/lib/action-result'
import { getAppContext } from '@/lib/context'
import { matchActions, type AppAction } from './actions-registry'
import { searchAll, type SearchResult } from './search'

export type GlobalSearchResult = { actions: Pick<AppAction, 'id' | 'label' | 'href' | 'theme'>[]; results: SearchResult[] }

export async function globalSearch(q: string): Promise<ActionResult<GlobalSearchResult>> {
  const ctx = await getAppContext()
  const actions = matchActions(q, ctx.account.modules, ctx.role).map(({ id, label, href, theme }) => ({ id, label, href, theme }))
  const results = await withUserDb(ctx.userId, tx => searchAll(tx, ctx.account.id, q, ctx.role, ctx.account.modules))
  return ok({ actions, results })
}
