'use server'

import { withUserDb } from '@/db/client'
import { ok, type ActionResult } from '@/lib/action-result'
import { getAppContext } from '@/lib/context'
import { matchActions } from './actions-registry'
import { searchAll, type SearchResult } from './search'

export type GlobalSearchResult = { actions: { id: string; label: string; href: string }[]; results: SearchResult[] }

export async function globalSearch(q: string): Promise<ActionResult<GlobalSearchResult>> {
  const ctx = await getAppContext()
  const actions = matchActions(q, ctx.account.modules, ctx.role).map(({ id, label, href }) => ({ id, label, href }))
  const results = await withUserDb(ctx.userId, tx => searchAll(tx, ctx.account.id, q))
  return ok({ actions, results })
}
