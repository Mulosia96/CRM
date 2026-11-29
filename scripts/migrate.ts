// Applies the database migrations (drizzle/) and, unlike `drizzle-kit migrate`, prints why one fails.
// Used by the Render build (render.yaml). Never prints DATABASE_URL.
import { config as loadEnv } from 'dotenv'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

loadEnv({ path: '.env.local', quiet: true })

async function main() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL manca')
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  try {
    await migrate(drizzle(sql), { migrationsFolder: 'drizzle' })
    console.log('Migrazioni applicate')
  } finally {
    await sql.end()
  }
}

main().catch(e => {
  const err = e as { message?: string; cause?: { message?: string; detail?: string; hint?: string; where?: string } }
  console.error('Migrazioni non riuscite:', err.cause?.message ?? err.message)
  for (const k of ['detail', 'hint', 'where'] as const) if (err.cause?.[k]) console.error(`${k}: ${err.cause[k]}`)
  if (err.message && err.cause?.message) console.error('Istruzione:', err.message.slice(0, 600))
  process.exit(1)
})
