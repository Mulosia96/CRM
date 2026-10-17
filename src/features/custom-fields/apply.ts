import 'server-only'
import type { Tx } from '@/db/client'
import type { CustomObjectType } from '@/db/schema'
import { listCustomFields } from './service'
import { validateCustomValues, type CustomValue } from './validate'

/** Validates the custom values sent with a form against the account's field definitions. */
export async function checkCustomValues(
  tx: Tx,
  accountId: string,
  objectType: CustomObjectType,
  values: Record<string, unknown> | undefined,
): Promise<{ ok: true; values: Record<string, CustomValue> | undefined } | { ok: false; error: string }> {
  if (values === undefined) return { ok: true, values: undefined }
  const defs = await listCustomFields(tx, accountId, objectType)
  const r = validateCustomValues(defs, values)
  if (r.ok) return r
  const [key, message] = Object.entries(r.errors)[0]
  const label = defs.find(d => d.key === key)?.label ?? key
  return { ok: false, error: `${label}: ${message}` }
}
