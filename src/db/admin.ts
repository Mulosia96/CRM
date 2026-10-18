import 'server-only'
import { drizzle } from 'drizzle-orm/postgres-js'
import { getPgClient } from './connection'
import * as schema from './schema'

/**
 * Bypasses Row Level Security. Only for system jobs and tests —
 * never to serve a user request.
 */
export const adminDb = drizzle(getPgClient(), { schema })
