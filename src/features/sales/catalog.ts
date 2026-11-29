import 'server-only'
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { withUserDb, type Tx } from '@/db/client'
import { catalogItems } from '@/db/schema'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { requirePermission } from '@/features/members/permissions'
import { recordAudit } from '@/features/audit/record'
import { VAT_RATES, type VatRate } from './totals'

// The catalogue of products and services (plan tappa 7, Task 4). Prices in cents, VAT excluded.

export const UNITS = ['pezzo', 'ora', 'giorno', 'metro', 'metro quadro', 'kg', 'a corpo']

export type CatalogItem = {
  id: string
  name: string
  description: string | null
  unitPriceCents: number
  vatRate: VatRate
  vatNote: string | null
  unit: string | null
}

export async function listCatalog(tx: Tx, accountId: string, q?: string): Promise<CatalogItem[]> {
  const parts = [eq(catalogItems.accountId, accountId), isNull(catalogItems.archivedAt)]
  if (q?.trim()) parts.push(sql`${catalogItems.name} ilike ${'%' + q.trim().replace(/[\\%_]/g, m => `\\${m}`) + '%'}`)
  return tx
    .select({
      id: catalogItems.id,
      name: catalogItems.name,
      description: catalogItems.description,
      unitPriceCents: catalogItems.unitPriceCents,
      vatRate: catalogItems.vatRate,
      vatNote: catalogItems.vatNote,
      unit: catalogItems.unit,
    })
    .from(catalogItems)
    .where(and(...parts))
    .orderBy(asc(sql`lower(${catalogItems.name})`))
    .limit(500)
}

export const catalogInput = z
  .object({
    name: z.string().trim().min(1, 'Scrivi il nome').max(160, 'Il nome è troppo lungo'),
    description: z
      .string()
      .trim()
      .max(1000)
      .nullish()
      .transform(v => v || null),
    unitPriceCents: z.number().int().min(0, 'Il prezzo non può essere negativo').max(1_000_000_000),
    vatRate: z.union(VAT_RATES.map(r => z.literal(r)) as [z.ZodLiteral<22>, z.ZodLiteral<10>, z.ZodLiteral<5>, z.ZodLiteral<4>, z.ZodLiteral<0>]),
    vatNote: z
      .string()
      .trim()
      .max(200)
      .nullish()
      .transform(v => v || null),
    unit: z
      .string()
      .trim()
      .max(30)
      .nullish()
      .transform(v => v || null),
  })
  .refine(v => v.vatRate !== 0 || v.vatNote, { message: 'Con IVA 0 scrivi la dicitura dell’esenzione, per esempio “Esente art. 10 DPR 633/72”' })
export type CatalogInput = z.input<typeof catalogInput>

export async function saveCatalogItemFor(ctx: ServiceCtx, id: string | null, input: CatalogInput): Promise<ActionResult<{ id: string }>> {
  const denied = requirePermission(ctx, 'sales', 'edit')
  if (denied) return denied
  const parsed = catalogInput.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Dati non validi', 'invalid')
  const v = { ...parsed.data, vatNote: parsed.data.vatRate === 0 ? parsed.data.vatNote : null }
  return withUserDb(ctx.userId, async tx => {
    let rowId = id
    if (id) {
      const r = await tx
        .update(catalogItems)
        .set(v)
        .where(and(eq(catalogItems.accountId, ctx.accountId), eq(catalogItems.id, id)))
        .returning({ id: catalogItems.id })
      if (r.length === 0) return fail('Voce del catalogo non trovata', 'not_found')
    } else {
      const [r] = await tx
        .insert(catalogItems)
        .values({ accountId: ctx.accountId, ...v })
        .returning({ id: catalogItems.id })
      rowId = r.id
    }
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'catalog_changed',
      entityType: 'catalog_item',
      entityId: rowId!,
      details: { op: id ? 'updated' : 'created', name: v.name },
    })
    return ok({ id: rowId! })
  })
}

/** Out of the catalogue; quotes that used it keep their lines. */
export async function archiveCatalogItemFor(ctx: ServiceCtx, id: string): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'sales', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const r = await tx
      .update(catalogItems)
      .set({ archivedAt: new Date() })
      .where(and(eq(catalogItems.accountId, ctx.accountId), eq(catalogItems.id, id)))
      .returning({ name: catalogItems.name })
    if (r.length === 0) return fail('Voce del catalogo non trovata', 'not_found')
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: 'catalog_changed',
      entityType: 'catalog_item',
      entityId: id,
      details: { op: 'archived', name: r[0].name },
    })
    return ok(null)
  })
}
