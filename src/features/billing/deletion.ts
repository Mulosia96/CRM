import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { and, eq, lte } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { accounts, deletedAccounts, subscriptions } from '@/db/schema'

// The end of a cancelled subscription (plan tappa 8, Task 7): 30 days of read-only to download everything, then the
// data is deleted for good. Only the id, the plan and the dates stay, in deleted_accounts.

const BUCKETS = ['email-images', 'product-images', 'contracts', 'social-media']

/** Uploaded files are kept under "<accountId>/" in each bucket. */
async function deleteFiles(accountId: string) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  for (const bucket of BUCKETS) {
    const storage = client.storage.from(bucket)
    for (;;) {
      const { data, error } = await storage.list(accountId, { limit: 100 })
      if (error) throw new Error(`File dell’account non letti (${bucket}): ${error.message}`)
      if (!data || data.length === 0) break
      const { error: rm } = await storage.remove(data.map(f => `${accountId}/${f.name}`))
      if (rm) throw new Error(`File dell’account non cancellati (${bucket}): ${rm.message}`)
      if (data.length < 100) break
    }
  }
}

/** Deletes one account and everything in it (every table has account_id with on delete cascade). */
export async function deleteAccountForGood(accountId: string): Promise<void> {
  await deleteFiles(accountId)
  await adminDb.transaction(async tx => {
    const [a] = await tx
      .select({ createdAt: accounts.createdAt, planKey: subscriptions.planKey })
      .from(accounts)
      .leftJoin(subscriptions, eq(subscriptions.accountId, accounts.id))
      .where(eq(accounts.id, accountId))
    if (!a) return
    await tx.insert(deletedAccounts).values({ accountId, planKey: a.planKey, createdAt: a.createdAt }).onConflictDoNothing()
    await tx.delete(accounts).where(eq(accounts.id, accountId))
  })
}

/** Daily: the cancelled accounts whose 30 days are over. Free months given by Simone keep an account. */
export async function deleteExpiredAccounts(now: Date): Promise<number> {
  const due = await adminDb
    .select({ accountId: subscriptions.accountId, freeUntil: subscriptions.freeUntil })
    .from(subscriptions)
    .where(and(eq(subscriptions.status, 'cancelled'), lte(subscriptions.deleteAfter, now)))
  let deleted = 0
  for (const d of due) {
    if (d.freeUntil && d.freeUntil > now) continue
    try {
      await deleteAccountForGood(d.accountId)
      deleted++
    } catch (e) {
      // One account that cannot be deleted (storage down…) is tried again the next day; the others go on.
      console.error('[abbonamenti] cancellazione non riuscita', d.accountId, e)
    }
  }
  return deleted
}
