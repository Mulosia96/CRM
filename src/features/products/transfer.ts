import 'server-only'
import { and, asc, eq, sql } from 'drizzle-orm'
import { withUserDb } from '@/db/client'
import { catalogItems } from '@/db/schema'
import { recordAudit } from '@/features/audit/record'
import { hasProductPricing } from '@/features/billing/limits'
import { toXlsx } from '@/features/export/xlsx'
import { ImportFileError, parseFile } from '@/features/import/parse'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { PRODUCT_COLUMNS, readProductSheet } from './sheet'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** All the products as Excel, with the columns the import reads back. The cost only on the plans with it. */
export async function exportProductsFor(ctx: ServiceCtx): Promise<ActionResult<{ bytes: Uint8Array; filename: string; contentType: string }>> {
  const denied = requirePermission(ctx, 'products', 'export')
  if (denied) return denied
  const pricing = await hasProductPricing(ctx.accountId)
  return withUserDb(ctx.userId, async tx => {
    const rows = await tx
      .select()
      .from(catalogItems)
      .where(eq(catalogItems.accountId, ctx.accountId))
      .orderBy(asc(sql`lower(${catalogItems.name})`))
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'export', details: { object: 'products', format: 'xlsx', rows: rows.length } })
    const headers = PRODUCT_COLUMNS.filter(c => pricing || c !== 'Costo')
    const bytes = await toXlsx(
      [...headers],
      rows.map(p => {
        const all: Record<(typeof PRODUCT_COLUMNS)[number], string | number | null> = {
          Codice: p.code,
          Nome: p.name,
          Categoria: p.category,
          Descrizione: p.description,
          Prezzo: p.unitPriceCents / 100,
          IVA: p.vatRate,
          'Dicitura esenzione': p.vatNote,
          Unità: p.unit,
          Costo: p.costCents === null ? null : p.costCents / 100,
          Attivo: p.archivedAt ? 'no' : 'sì',
        }
        return headers.map(h => all[h])
      }),
      'Prodotti',
    )
    return ok({ bytes, filename: `prodotti-${new Date().toISOString().slice(0, 10)}.xlsx`, contentType: XLSX })
  })
}

export type ProductImportResult = { created: number; updated: number; errors: { row: number; message: string }[] }

/**
 * Products from Excel or CSV: a row with the code of a product updates it, a row without code updates the product
 * with the same name, the others are new. Rows with problems are skipped and listed; the others are saved.
 */
export async function importProductsFor(ctx: ServiceCtx, file: { name: string; bytes: Uint8Array }): Promise<ActionResult<ProductImportResult>> {
  const denied = requirePermission(ctx, 'products', 'edit')
  if (denied) return denied
  let parsed
  try {
    parsed = await parseFile(file.name, file.bytes)
  } catch (e) {
    if (e instanceof ImportFileError) return fail(e.message, 'invalid')
    throw e
  }
  const sheet = readProductSheet(parsed.headers, parsed.rows)
  if (sheet.missing.length > 0) return fail(`Nel file mancano le colonne ${sheet.missing.join(' e ')}. Scarica il modello dalla pagina e riprova.`, 'invalid')
  const pricing = await hasProductPricing(ctx.accountId)
  return withUserDb(ctx.userId, async tx => {
    const existing = await tx
      .select({ id: catalogItems.id, code: catalogItems.code, name: catalogItems.name })
      .from(catalogItems)
      .where(eq(catalogItems.accountId, ctx.accountId))
    const byCode = new Map(existing.filter(p => p.code).map(p => [p.code!.toLowerCase(), p.id]))
    const byName = new Map(existing.filter(p => !p.code).map(p => [p.name.toLowerCase(), p.id]))
    let created = 0
    let updated = 0
    for (const r of sheet.rows) {
      const values = {
        code: r.code,
        name: r.name,
        category: r.category,
        description: r.description,
        unitPriceCents: r.unitPriceCents,
        vatRate: r.vatRate,
        vatNote: r.vatNote,
        unit: r.unit,
        ...(pricing ? { costCents: r.costCents } : {}),
        archivedAt: r.active ? null : new Date(),
        updatedAt: new Date(),
      }
      const id = r.code ? byCode.get(r.code.toLowerCase()) : byName.get(r.name.toLowerCase())
      if (id) {
        await tx
          .update(catalogItems)
          .set(values)
          .where(and(eq(catalogItems.accountId, ctx.accountId), eq(catalogItems.id, id)))
        updated++
      } else {
        const [row] = await tx
          .insert(catalogItems)
          .values({ accountId: ctx.accountId, ...values })
          .returning({ id: catalogItems.id })
        if (r.code) byCode.set(r.code.toLowerCase(), row.id)
        else byName.set(r.name.toLowerCase(), row.id)
        created++
      }
    }
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'catalog_changed',
      entityType: 'catalog_item',
      details: { op: 'imported', created, updated, skipped: sheet.errors.length },
    })
    return ok({ created, updated, errors: sheet.errors })
  })
}

