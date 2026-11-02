import 'server-only'
import { and, asc, eq, sql } from 'drizzle-orm'
import { withUserDb, type Tx } from '@/db/client'
import { companies, contacts, customFieldDefs, type CustomObjectType } from '@/db/schema'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'
import { recordAudit } from '@/features/audit/record'
import { fieldKeyFromLabel, type CustomFieldDef, type CustomFieldType } from './validate'

export type CustomFieldRow = CustomFieldDef & { id: string; objectType: CustomObjectType }

export async function listCustomFields(tx: Tx, accountId: string, objectType: CustomObjectType): Promise<CustomFieldRow[]> {
  return tx
    .select({
      id: customFieldDefs.id,
      objectType: customFieldDefs.objectType,
      key: customFieldDefs.key,
      label: customFieldDefs.label,
      type: customFieldDefs.type,
      options: customFieldDefs.options,
    })
    .from(customFieldDefs)
    .where(and(eq(customFieldDefs.accountId, accountId), eq(customFieldDefs.objectType, objectType)))
    .orderBy(asc(customFieldDefs.position), asc(customFieldDefs.createdAt))
}

type NewField = { objectType: CustomObjectType; label: string; type: CustomFieldType; options: string[] }

function cleanOptions(options: string[]): string[] {
  return [...new Set(options.map(o => o.trim()).filter(Boolean))]
}

export async function createCustomFieldFor(ctx: ServiceCtx, f: NewField): Promise<ActionResult<{ id: string; key: string }>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  const label = f.label.trim()
  const key = fieldKeyFromLabel(label)
  if (!key) return fail('Scrivi il nome del campo', 'invalid')
  const options = cleanOptions(f.options)
  if (f.type === 'select' && options.length === 0) return fail('Aggiungi almeno una opzione', 'invalid')
  const inserted = await withUserDb(ctx.userId, async tx => {
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${customFieldDefs.position}), -1) + 1` })
      .from(customFieldDefs)
      .where(and(eq(customFieldDefs.accountId, ctx.accountId), eq(customFieldDefs.objectType, f.objectType)))
    return tx
      .insert(customFieldDefs)
      .values({ accountId: ctx.accountId, objectType: f.objectType, key, label, type: f.type, options, position: next })
      .onConflictDoNothing()
      .returning({ id: customFieldDefs.id, key: customFieldDefs.key })
  })
  if (inserted.length === 0) return fail('Esiste già un campo con questo nome', 'conflict')
  return ok(inserted[0])
}

/** Label and options can change; the key and the type stay, so stored values remain valid. */
export async function updateCustomFieldFor(ctx: ServiceCtx, id: string, f: { label: string; options: string[] }): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  if (!f.label.trim()) return fail('Scrivi il nome del campo', 'invalid')
  await withUserDb(ctx.userId, tx =>
    tx
      .update(customFieldDefs)
      .set({ label: f.label.trim(), options: cleanOptions(f.options) })
      .where(and(eq(customFieldDefs.accountId, ctx.accountId), eq(customFieldDefs.id, id))),
  )
  return ok(null)
}

/** Removes the field and its values from every person or company of the account. */
export async function deleteCustomFieldFor(ctx: ServiceCtx, id: string): Promise<ActionResult<{ key: string; objectType: CustomObjectType }>> {
  const denied = requirePermission(ctx, 'settings', 'edit')
  if (denied) return denied
  return withUserDb(ctx.userId, async tx => {
    const [def] = await tx
      .delete(customFieldDefs)
      .where(and(eq(customFieldDefs.accountId, ctx.accountId), eq(customFieldDefs.id, id)))
      .returning({ key: customFieldDefs.key, objectType: customFieldDefs.objectType })
    if (!def) return fail('Campo non trovato', 'not_found')
    const table = def.objectType === 'company' ? companies : def.objectType === 'contact' ? contacts : null
    if (table) {
      await tx
        .update(table)
        .set({ custom: sql`${table.custom} - ${def.key}::text` })
        .where(and(eq(table.accountId, ctx.accountId), sql`${table.custom} ? ${def.key}::text`))
    }
    await recordAudit(tx, { accountId: ctx.accountId, actorUserId: ctx.userId, action: 'custom_field_deleted', details: def })
    return ok(def)
  })
}
