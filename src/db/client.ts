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
