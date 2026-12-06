import 'server-only'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, ne, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { catalogItems, companies, orderLines, orders, priceLists, productPrices, quoteLines, quotes } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { hasProductPricing } from '@/features/billing/limits'
import { can, requirePermission } from '@/features/members/permissions'
import { VAT_RATES, type VatRate } from '@/features/sales/totals'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { escapeLike } from '@/lib/sql-helpers'

// Prodotti (plan tappa 10, Task 4): the catalogue of the quotes becomes a section of its own, for every plan, used by
// quotes and orders. Purchase cost and price lists only on the plans with productPricing (choice 4B). Prices in cents,
// VAT excluded. The table keeps its name catalog_items.

export const UNITS = ['pezzo', 'ora', 'giorno', 'metro', 'metro quadro', 'kg', 'litro', 'confezione', 'a corpo']

export type ProductRow = {
  id: string
  name: string
  code: string | null
  category: string | null
  description: string | null
  unitPriceCents: number
  costCents: number | null
  vatRate: VatRate
  vatNote: string | null
  unit: string | null
  imagePath: string | null
  active: boolean
  updatedAt: Date
}

const columns = {
  id: catalogItems.id,
  name: catalogItems.name,
  code: catalogItems.code,
  category: catalogItems.category,
  description: catalogItems.description,
  unitPriceCents: catalogItems.unitPriceCents,
  costCents: catalogItems.costCents,
  vatRate: catalogItems.vatRate,
  vatNote: catalogItems.vatNote,
  unit: catalogItems.unit,
  imagePath: catalogItems.imagePath,
  active: sql<boolean>`${catalogItems.archivedAt} is null`,
  updatedAt: catalogItems.updatedAt,
}

export type ProductFilters = { q?: string; category?: string; active?: 'yes' | 'no' | 'all'; page?: number; pageSize?: number }

function productWhere(accountId: string, f: ProductFilters): SQL {
  const parts: (SQL | undefined)[] = [eq(catalogItems.accountId, accountId)]
  const q = f.q?.trim().toLowerCase()
  if (q) {
    const like = `%${escapeLike(q)}%`
    parts.push(sql`(lower(${catalogItems.name}) like ${like} or lower(coalesce(${catalogItems.code}, '')) like ${like})`)
  }
  if (f.category) parts.push(eq(catalogItems.category, f.category))
  if ((f.active ?? 'yes') === 'yes') parts.push(isNull(catalogItems.archivedAt))
  if (f.active === 'no') parts.push(isNotNull(catalogItems.archivedAt))
  return and(...parts)!
}

export async function listProducts(tx: Tx, accountId: string, f: ProductFilters = {}): Promise<{ rows: ProductRow[]; total: number }> {
  const where = productWhere(accountId, f)
  const pageSize = f.pageSize ?? 50
  const [rows, [{ total }]] = await Promise.all([
    tx
      .select(columns)
      .from(catalogItems)
      .where(where)
      .orderBy(asc(sql`lower(${catalogItems.name})`), asc(catalogItems.id))
      .limit(pageSize)
      .offset((Math.max(f.page ?? 1, 1) - 1) * pageSize),
    tx.select({ total: count() }).from(catalogItems).where(where),
  ])
  return { rows, total }
}

export async function listCategories(tx: Tx, accountId: string): Promise<string[]> {
  const rows = await tx
    .selectDistinct({ c: catalogItems.category })
    .from(catalogItems)
    .where(and(eq(catalogItems.accountId, accountId), isNotNull(catalogItems.category)))
    .orderBy(asc(catalogItems.category))
  return rows.map(r => r.c!).filter(Boolean)
}

export async function getProduct(tx: Tx, accountId: string, id: string): Promise<ProductRow | null> {
  const [row] = await tx
    .select(columns)
    .from(catalogItems)
    .where(and(eq(catalogItems.accountId, accountId), eq(catalogItems.id, id)))
  return row ?? null
}

/** The prices of a product in each price list (Pro). */
export async function pricesOf(tx: Tx, accountId: string, id: string): Promise<Record<string, number>> {
  const rows = await tx
    .select({ list: productPrices.priceListId, cents: productPrices.unitPriceCents })
    .from(productPrices)
    .where(and(eq(productPrices.accountId, accountId), eq(productPrices.itemId, id)))
  return Object.fromEntries(rows.map(r => [r.list, r.cents]))
}

export type ProductUse = { quotes: number; orders: number; sold12m: number; revenue12mCents: number }

/** Where a product is used, and how much it sold in the last 12 months (completed orders). */
export async function productUse(tx: Tx, accountId: string, id: string, role: ServiceCtx['role']): Promise<ProductUse> {
  const since = new Date(Date.now() - 365 * 86_400_000)
  const [q] = can(role, 'sales', 'view')
    ? await tx
        .select({ n: sql<number>`count(distinct ${quoteLines.quoteId})::int` })
        .from(quoteLines)
        .where(and(eq(quoteLines.accountId, accountId), eq(quoteLines.catalogItemId, id)))
    : [{ n: 0 }]
  const [o] = can(role, 'orders', 'view')
    ? await tx
        .select({
          n: sql<number>`count(distinct ${orderLines.orderId})::int`,
          sold: sql<number>`coalesce(sum(${orderLines.quantity}) filter (where ${orders.orderedAt} >= ${since.toISOString()}::timestamptz), 0)::int`,
          revenue: sql<number>`coalesce(sum(${orderLines.quantity} * ${orderLines.unitPriceCents}) filter (where ${orders.orderedAt} >= ${since.toISOString()}::timestamptz), 0)::bigint`,
        })
        .from(orderLines)
        .innerJoin(orders, eq(orders.id, orderLines.orderId))
        .where(and(eq(orderLines.accountId, accountId), eq(orderLines.productId, id), eq(orders.status, 'completed')))
    : [{ n: 0, sold: 0, revenue: 0 }]
  return { quotes: q?.n ?? 0, orders: o?.n ?? 0, sold12m: Number(o?.sold ?? 0), revenue12mCents: Number(o?.revenue ?? 0) }
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform(v => v || null)

export const productInput = z
  .object({
    name: z.string().trim().min(1, 'Scrivi il nome').max(160, 'Il nome è troppo lungo'),
    code: optionalText(40),
    category: optionalText(60),
    description: optionalText(1000),
    unitPriceCents: z.number().int().min(0, 'Il prezzo non può essere negativo').max(1_000_000_000),
    vatRate: z.union(VAT_RATES.map(r => z.literal(r)) as [z.ZodLiteral<22>, z.ZodLiteral<10>, z.ZodLiteral<5>, z.ZodLiteral<4>, z.ZodLiteral<0>]),
    vatNote: optionalText(200),
    unit: optionalText(30),
    /** Pro: purchase cost (for the margin) and the price of each list; ignored on the other plans. */
    costCents: z.number().int().min(0, 'Il costo non può essere negativo').max(1_000_000_000).nullish(),
    prices: z.record(z.string().uuid(), z.number().int().min(0).max(1_000_000_000).nullable()).optional(),
  })
  .refine(v => v.vatRate !== 0 || v.vatNote, { message: 'Con IVA 0 scrivi la dicitura dell’esenzione, per esempio “Esente art. 10 DPR 633/72”' })
export type ProductInput = z.input<typeof productInput>

async function codeTaken(tx: Tx, accountId: string, code: string, exceptId: string | null) {
  const [row] = await tx
    .select({ name: catalogItems.name })
    .from(catalogItems)
    .where(and(eq(catalogItems.accountId, accountId), sql`lower(${catalogItems.code}) = ${code.toLowerCase()}`, exceptId ? ne(catalogItems.id, exceptId) : undefined))
    .limit(1)
  return row ? fail(`Il codice ${code} è già usato da “${row.name}”`, 'conflict') : null
}

export async function saveProductFor(ctx: ServiceCtx, id: string | null, input: ProductInput): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'products', 'edit')
  if (denied) return denied
  const parsed = productInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  const { prices, costCents, ...v } = parsed.data
  const pricing = await hasProductPricing(ctx.accountId)
  const values = { ...v, vatNote: v.vatRate === 0 ? v.vatNote : null, ...(pricing && costCents !== undefined ? { costCents } : {}), updatedAt: new Date() }
  return withUserDb(ctx.userId, async tx => {
    if (values.code) {
      const taken = await codeTaken(tx, ctx.accountId, values.code, id)
      if (taken) return taken
    }
    const listIds = pricing && prices ? Object.keys(prices) : []
    if (listIds.length > 0) {
      const found = await tx
        .select({ id: priceLists.id })
        .from(priceLists)
        .where(and(eq(priceLists.accountId, ctx.accountId), inArray(priceLists.id, listIds)))
      if (found.length !== listIds.length) return fail('Listino non trovato', 'not_found')
    }
    let rowId = id
    if (id) {
      const r = await tx
        .update(catalogItems)
        .set(values)
        .where(and(eq(catalogItems.accountId, ctx.accountId), eq(catalogItems.id, id)))
        .returning({ id: catalogItems.id })
      if (r.length === 0) return fail('Prodotto non trovato', 'not_found')
    } else {
      const [r] = await tx
        .insert(catalogItems)
        .values({ accountId: ctx.accountId, ...values })
        .returning({ id: catalogItems.id })
      rowId = r.id
    }
    if (pricing && prices) {
      for (const [listId, cents] of Object.entries(prices)) {
        if (cents === null) {
          await tx.delete(productPrices).where(and(eq(productPrices.itemId, rowId!), eq(productPrices.priceListId, listId)))
        } else {
          await tx
            .insert(productPrices)
            .values({ accountId: ctx.accountId, itemId: rowId!, priceListId: listId, unitPriceCents: cents })
            .onConflictDoUpdate({ target: [productPrices.itemId, productPrices.priceListId], set: { unitPriceCents: cents } })
        }
      }
    }
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'catalog_changed',
      entityType: 'catalog_item',
      entityId: rowId!,
      details: { op: id ? 'updated' : 'created', name: values.name },
    })
    return ok({ id: rowId! })
  })
}

/** Active or not: a product not active stays in the old quotes and orders, but is not offered any more. */
export async function setProductActiveFor(ctx: ServiceCtx, id: string, active: boolean): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'products', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const r = await tx
      .update(catalogItems)
      .set({ archivedAt: active ? null : new Date(), updatedAt: new Date() })
      .where(and(eq(catalogItems.accountId, ctx.accountId), eq(catalogItems.id, id)))
      .returning({ name: catalogItems.name })
    if (r.length === 0) return fail('Prodotto non trovato', 'not_found')
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'catalog_changed',
      entityType: 'catalog_item',
      entityId: id,
      details: { op: active ? 'restored' : 'archived', name: r[0].name },
    })
    return ok(null)
  })
}

/** Deleted for good only when no quote or order uses it; otherwise the CRM says where and suggests "not active". */
export async function deleteProductFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'products', 'delete')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const [q] = await tx.select({ n: count() }).from(quoteLines).where(and(eq(quoteLines.accountId, ctx.accountId), eq(quoteLines.catalogItemId, id)))
    const [o] = await tx.select({ n: count() }).from(orderLines).where(and(eq(orderLines.accountId, ctx.accountId), eq(orderLines.productId, id)))
    // Lines the role cannot read still count: the check is repeated as the system.
    const used = (q?.n ?? 0) + (o?.n ?? 0) > 0 || (await usedAnywhere(tx, ctx.accountId, id))
    if (used)
      return fail(
        'Questo prodotto è in preventivi o ordini già fatti: non si può eliminare. Toglilo dai prodotti attivi, così non viene più proposto.',
        'conflict',
      )
    const r = await tx
      .delete(catalogItems)
      .where(and(eq(catalogItems.accountId, ctx.accountId), eq(catalogItems.id, id)))
      .returning({ name: catalogItems.name })
    if (r.length === 0) return fail('Prodotto non trovato', 'not_found')
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'catalog_changed',
      entityType: 'catalog_item',
      entityId: id,
      details: { op: 'deleted', name: r[0].name },
    })
    return ok(null)
  })
}

async function usedAnywhere(tx: Tx, accountId: string, id: string): Promise<boolean> {
  const [r] = (await tx.execute(sql`select public.product_in_use(${accountId}::uuid, ${id}::uuid) as used`)) as unknown as { used: boolean }[]
  return Boolean(r?.used)
}

// --- Listini (Pro) --------------------------------------------------------------------------------------------

export type PriceList = { id: string; name: string; companies: number }

export async function listPriceLists(tx: Tx, accountId: string): Promise<PriceList[]> {
  return tx
    .select({
      id: priceLists.id,
      name: priceLists.name,
      companies: sql<number>`(select count(*)::int from ${companies} c where c.price_list_id = ${priceLists.id} and c.deleted_at is null)`,
    })
    .from(priceLists)
    .where(eq(priceLists.accountId, accountId))
    .orderBy(asc(sql`lower(${priceLists.name})`))
}

const listName = z.string().trim().min(1, 'Scrivi il nome del listino').max(80, 'Il nome è troppo lungo')

async function pricingAllowed(ctx: ServiceCtx): Promise<ActionResult<never> | null> {
  return (await hasProductPricing(ctx.accountId)) ? null : fail('I listini sono compresi nel piano Pro.', 'forbidden')
}

export async function savePriceListFor(ctx: ServiceCtx, id: string | null, name: string): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'products', 'edit') ?? (await pricingAllowed(ctx))
  if (denied) return denied
  const n = listName.safeParse(name)
  if (!n.success) return fail(n.error.issues[0].message, 'invalid')
  return withUserDb(ctx.userId, async tx => {
    const [same] = await tx
      .select({ id: priceLists.id })
      .from(priceLists)
      .where(and(eq(priceLists.accountId, ctx.accountId), sql`lower(${priceLists.name}) = ${n.data.toLowerCase()}`, id ? ne(priceLists.id, id) : undefined))
    if (same) return fail('C’è già un listino con questo nome', 'conflict')
    if (id) {
      const r = await tx
        .update(priceLists)
        .set({ name: n.data })
        .where(and(eq(priceLists.accountId, ctx.accountId), eq(priceLists.id, id)))
        .returning({ id: priceLists.id })
      return r.length ? ok({ id }) : fail('Listino non trovato', 'not_found')
    }
    const [r] = await tx.insert(priceLists).values({ accountId: ctx.accountId, name: n.data }).returning({ id: priceLists.id })
    return ok({ id: r.id })
  })
}

/** The companies with this list go back to the normal prices; quotes already made keep theirs. */
export async function deletePriceListFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'products', 'delete')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const r = await tx
      .delete(priceLists)
      .where(and(eq(priceLists.accountId, ctx.accountId), eq(priceLists.id, id)))
      .returning({ id: priceLists.id })
    return r.length ? ok(null) : fail('Listino non trovato', 'not_found')
  })
}

/** The list of a company (Pro): its prices are used in its quotes. */
export async function setCompanyPriceListFor(ctx: ServiceCtx, companyId: string, priceListId: string | null): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'contacts', 'edit') ?? (priceListId ? await pricingAllowed(ctx) : null)
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    if (priceListId) {
      const [l] = await tx
        .select({ id: priceLists.id })
        .from(priceLists)
        .where(and(eq(priceLists.accountId, ctx.accountId), eq(priceLists.id, priceListId)))
      if (!l) return fail('Listino non trovato', 'not_found')
    }
    const r = await tx
      .update(companies)
      .set({ priceListId })
      .where(and(eq(companies.accountId, ctx.accountId), eq(companies.id, companyId), isNull(companies.deletedAt)))
      .returning({ id: companies.id })
    return r.length ? ok(null) : fail('Azienda non trovata', 'not_found')
  })
}

// --- Search for quotes and orders -----------------------------------------------------------------------------

export type ProductChoice = { id: string; name: string; code: string | null; unitPriceCents: number; vatRate: VatRate; vatNote: string | null; unit: string | null; description: string | null }

/**
 * Active products matching a name or a code, for the lines of a quote or an order. With a price list (the company of
 * the quote has one, Pro) the price is the one of the list when it has it.
 */
export async function searchProducts(tx: Tx, accountId: string, q: string, priceListId: string | null = null, limit = 20): Promise<ProductChoice[]> {
  const text = q.trim().toLowerCase()
  const like = `%${escapeLike(text)}%`
  const rows = await tx
    .select({
      id: catalogItems.id,
      name: catalogItems.name,
      code: catalogItems.code,
      unitPriceCents: priceListId ? sql<number>`coalesce(${productPrices.unitPriceCents}, ${catalogItems.unitPriceCents})` : catalogItems.unitPriceCents,
      vatRate: catalogItems.vatRate,
      vatNote: catalogItems.vatNote,
      unit: catalogItems.unit,
      description: catalogItems.description,
    })
    .from(catalogItems)
    .leftJoin(productPrices, priceListId ? and(eq(productPrices.itemId, catalogItems.id), eq(productPrices.priceListId, priceListId)) : sql`false`)
    .where(
      and(
        eq(catalogItems.accountId, accountId),
        isNull(catalogItems.archivedAt),
        text ? sql`(lower(${catalogItems.name}) like ${like} or lower(coalesce(${catalogItems.code}, '')) like ${like})` : undefined,
      ),
    )
    .orderBy(asc(sql`lower(${catalogItems.name})`))
    .limit(limit)
  return rows.map(r => ({ ...r, unitPriceCents: Number(r.unitPriceCents) }))
}

/** The price list of the company of a quote, when the plan has price lists. */
export async function priceListOfQuote(tx: Tx, accountId: string, quoteId: string): Promise<string | null> {
  if (!(await hasProductPricing(accountId))) return null
  const [r] = await tx
    .select({ list: companies.priceListId })
    .from(quotes)
    .innerJoin(companies, eq(companies.id, quotes.companyId))
    .where(and(eq(quotes.accountId, accountId), eq(quotes.id, quoteId)))
  return r?.list ?? null
}

/** Best sellers of the last N days (completed orders), for the products page. */
export async function bestSellers(tx: Tx, accountId: string, days = 90, limit = 5) {
  const since = new Date(Date.now() - days * 86_400_000)
  return tx
    .select({
      id: catalogItems.id,
      name: catalogItems.name,
      sold: sql<number>`sum(${orderLines.quantity})::int`,
      revenueCents: sql<number>`sum(${orderLines.quantity} * ${orderLines.unitPriceCents})::bigint`,
    })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .innerJoin(catalogItems, eq(catalogItems.id, orderLines.productId))
    .where(and(eq(orderLines.accountId, accountId), eq(orders.status, 'completed'), gte(orders.orderedAt, since)))
    .groupBy(catalogItems.id, catalogItems.name)
    .orderBy(desc(sql`sum(${orderLines.quantity})`))
    .limit(limit)
}

// --- Photo --------------------------------------------------------------------------------------------------------

const IMAGE_BUCKET = 'product-images'
const IMAGE_MAX_BYTES = 2 * 1024 * 1024
const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

const storage = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from(IMAGE_BUCKET)

/** The address of a photo, readable by anyone with the link (also the connected sites). */
export const productImageUrl = (path: string | null) =>
  path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${IMAGE_BUCKET}/${path}` : null

/** One photo per product: a new one takes the place of the old, which is removed from the storage. */
export async function setProductImageFor(ctx: ServiceCtx, id: string, file: File | null): Promise<ActionResult<{ url: string | null }>> {
  const denied = requirePermission(ctx, 'products', 'edit')
  if (denied) return denied
  let path: string | null = null
  if (file) {
    const ext = IMAGE_TYPES[file.type]
    if (!ext) return fail('Carica una foto PNG, JPG o WEBP', 'invalid')
    if (file.size > IMAGE_MAX_BYTES) return fail('La foto supera 2 MB: riducila e riprova', 'invalid')
  }
  const old = await withUserDb(ctx.userId, tx => getProduct(tx, ctx.accountId, id))
  if (!old) return fail('Prodotto non trovato', 'not_found')
  if (file) {
    path = `${ctx.accountId}/${id}-${randomUUID()}.${IMAGE_TYPES[file.type]}`
    const { error } = await storage().upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false })
    if (error) return fail('Non è stato possibile caricare la foto. Riprova.', 'invalid')
  }
  const saved = await withUserDb(ctx.userId, tx =>
    tx
      .update(catalogItems)
      .set({ imagePath: path, updatedAt: new Date() })
      .where(and(eq(catalogItems.accountId, ctx.accountId), eq(catalogItems.id, id)))
      .returning({ id: catalogItems.id }),
  )
  if (saved.length === 0) return fail('Prodotto non trovato', 'not_found')
  if (old.imagePath?.startsWith(`${ctx.accountId}/`)) await storage().remove([old.imagePath])
  return ok({ url: productImageUrl(path) })
}
