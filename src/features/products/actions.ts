'use server'

import { revalidatePath } from 'next/cache'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { currentServiceCtx } from '@/lib/service-ctx'
import { fail } from '@/lib/action-result'
import {
  deletePriceListFor,
  deleteProductFor,
  priceListOfQuote,
  savePriceListFor,
  saveProductFor,
  searchProducts,
  setCompanyPriceListFor,
  setProductActiveFor,
  setProductImageFor,
  type ProductChoice,
  type ProductInput,
} from './service'
import { importProductsFor } from './transfer'

const refresh = (id?: string) => {
  revalidatePath('/prodotti')
  if (id) revalidatePath(`/prodotti/${id}`)
}

export async function saveProduct(id: string | null, input: ProductInput) {
  const r = await saveProductFor(await currentServiceCtx(), id, input)
  if (r.ok) refresh(r.data.id)
  return r
}

export async function setProductActive(id: string, active: boolean) {
  const r = await setProductActiveFor(await currentServiceCtx(), id, active)
  refresh(id)
  return r
}

export async function deleteProduct(id: string) {
  const r = await deleteProductFor(await currentServiceCtx(), id)
  refresh()
  return r
}

export async function uploadProductImage(id: string, form: FormData) {
  const file = form.get('file')
  if (file !== null && !(file instanceof File)) return fail('Scegli una foto', 'invalid')
  const r = await setProductImageFor(await currentServiceCtx(), id, file)
  refresh(id)
  return r
}

export async function savePriceList(id: string | null, name: string) {
  const r = await savePriceListFor(await currentServiceCtx(), id, name)
  revalidatePath('/prodotti/listini')
  return r
}

export async function deletePriceList(id: string) {
  const r = await deletePriceListFor(await currentServiceCtx(), id)
  revalidatePath('/prodotti/listini')
  return r
}

export async function setCompanyPriceList(companyId: string, priceListId: string | null) {
  const r = await setCompanyPriceListFor(await currentServiceCtx(), companyId, priceListId)
  revalidatePath(`/aziende/${companyId}`)
  return r
}

/** Active products matching a name or a code, for the lines of a quote (with the list of its company) or an order. */
export async function findProducts(q: string, quoteId?: string): Promise<ProductChoice[]> {
  const ctx = await currentServiceCtx()
  if (!can(ctx.role, 'products', 'view') && !can(ctx.role, 'sales', 'view') && !can(ctx.role, 'orders', 'edit') && !can(ctx.role, 'loyalty_desk', 'edit')) return []
  return withUserDb(ctx.userId, async tx => {
    const list = quoteId ? await priceListOfQuote(tx, ctx.accountId, quoteId) : null
    return searchProducts(tx, ctx.accountId, q, list)
  })
}

export async function importProducts(form: FormData) {
  const file = form.get('file')
  if (!(file instanceof File)) return fail('Scegli un file Excel o CSV', 'invalid')
  const r = await importProductsFor(await currentServiceCtx(), { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })
  refresh()
  return r
}
