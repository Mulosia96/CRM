'use server'

import { revalidatePath } from 'next/cache'
import { withUserDb } from '@/db/client'
import { currentServiceCtx } from '@/lib/service-ctx'
import { can } from '@/features/members/permissions'
import { archiveCatalogItemFor, listCatalog, saveCatalogItemFor, type CatalogInput, type CatalogItem } from './catalog'

export async function saveCatalogItem(id: string | null, input: CatalogInput) {
  const r = await saveCatalogItemFor(await currentServiceCtx(), id, input)
  revalidatePath('/trattative/catalogo')
  return r
}

export async function archiveCatalogItem(id: string) {
  const r = await archiveCatalogItemFor(await currentServiceCtx(), id)
  revalidatePath('/trattative/catalogo')
  return r
}

/** Catalogue entries matching a name, for the lines of a quote. */
export async function searchCatalog(q: string): Promise<CatalogItem[]> {
  const ctx = await currentServiceCtx()
  if (!can(ctx.role, 'sales', 'view')) return []
  return withUserDb(ctx.userId, tx => listCatalog(tx, ctx.accountId, q))
}
