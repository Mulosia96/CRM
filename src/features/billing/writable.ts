import 'server-only'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'

/** public.account_writable read as the system: for the requests that arrive without a user (sites, public forms). */
export async function accountWritable(accountId: string): Promise<boolean> {
  const [r] = (await adminDb.execute<{ ok: boolean }>(sql`select public.account_writable(${accountId}::uuid) as ok`)) as unknown as { ok: boolean }[]
  return r?.ok ?? true
}

export const SITE_READ_ONLY_MESSAGE = 'Il CRM di questa attività è in sola lettura: per ora non riceve dati dal sito'
