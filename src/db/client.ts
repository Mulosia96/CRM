import 'server-only'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { getPgClient } from './connection'
import * as schema from './schema'

const db = drizzle(getPgClient(), { schema })

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * Runs `fn` in a transaction as the given user, with the `authenticated` role,
 * so Row Level Security decides which rows are visible. Every query made on
 * behalf of a user goes through here.
 */
export async function withUserDb<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const claims = JSON.stringify({ sub: userId, role: 'authenticated' })
  return db.transaction(async tx => {
    await tx.execute(sql`set local role authenticated`)
    await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`)
    return fn(tx)
  })
}

/**
 * Runs `fn` in a transaction for a request of a connected site, with the `crm_site` role:
 * RLS allows only the rows of `accountId` (the account of the verified site key), and the
 * role has privileges only on the tables the site API needs.
 */
export async function withSiteDb<T>(accountId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async tx => {
    await tx.execute(sql`set local role crm_site`)
    await tx.execute(sql`select set_config('app.site_account', ${accountId}, true)`)
    return fn(tx)
  })
}

/**
 * Email worker and public email links (pixel, click, unsubscribe, confirmation, Amazon notifications):
 * role crm_mail, limited to one account by RLS. The account comes from a signed token or from the queue.
 */
export async function withMailDb<T>(accountId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async tx => {
    await tx.execute(sql`set local role crm_mail`)
    await tx.execute(sql`select set_config('app.mail_account', ${accountId}, true)`)
    return fn(tx)
  })
}

/**
 * Inside a transaction of withUserDb: a few steps as crm_mail for one account, then back to the user.
 * For an operation the user is allowed to do (checked by the caller) that must move rows the user's role
 * cannot write, atomically with the rest — the merge of two contacts and its undo.
 */
export async function asMailRole<T>(tx: Tx, accountId: string, fn: () => Promise<T>): Promise<T> {
  await tx.execute(sql`set local role crm_mail`)
  await tx.execute(sql`select set_config('app.mail_account', ${accountId}, true)`)
  const result = await fn()
  await tx.execute(sql`set local role authenticated`)
  return result
}
