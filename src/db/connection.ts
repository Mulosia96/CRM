import postgres from 'postgres'

const globalForDb = globalThis as unknown as { pgClient?: ReturnType<typeof postgres> }

/** One postgres.js pool per process (survives Next.js hot reload in dev). */
export function getPgClient() {
  if (!globalForDb.pgClient) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL non impostata')
    globalForDb.pgClient = postgres(url, { prepare: false, max: 10 })
  }
  return globalForDb.pgClient
}
