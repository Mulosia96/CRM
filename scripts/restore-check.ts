// Restore test (design §6.3): restores a backup into a temporary database on the same server,
// compares the rows of the main tables with the original, then deletes the temporary database.
// Usage:  npm run restore-check -- --file backups/backup-2026-10-19.dump
import fs from 'node:fs'
import postgres from 'postgres'
import { CHECKED_TABLES, hostUrl, runTool, toolUrl } from './backup-lib'

async function counts(sql: postgres.Sql): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  for (const t of CHECKED_TABLES) {
    const [row] = await sql`select count(*)::int as n from ${sql('public')}.${sql(t)}`
    out[t] = row.n
  }
  return out
}

async function main(): Promise<boolean> {
  const i = process.argv.indexOf('--file')
  const file = i > 0 ? process.argv[i + 1] : undefined
  if (!file || !fs.existsSync(file)) {
    console.error('Indica il file del backup: --file <percorso del file .dump>')
    return false
  }

  const name = `restore_check_${Date.now()}`
  const admin = postgres(hostUrl(), { prepare: false, max: 1, onnotice: () => {} })
  await admin.unsafe(`create database ${name}`)
  try {
    // The temporary database needs what Supabase provides around the data: the trigram search extension.
    const scratch = postgres(hostUrl(name), { prepare: false, max: 1, onnotice: () => {} })
    try {
      await scratch.unsafe('drop schema public cascade; create schema extensions; create extension pg_trgm with schema extensions;')
    } finally {
      await scratch.end()
    }

    const restore = await runTool(process.env.PG_RESTORE || 'pg_restore', ['--no-owner', '--no-privileges', `--dbname=${toolUrl(name)}`], { stdinFrom: file })
    if (restore.code !== 0) {
      console.log(`Ripristino NON riuscito: pg_restore ha dato errori.\n${restore.stderr}`)
      return false
    }

    const restored = postgres(hostUrl(name), { prepare: false, max: 1 })
    let after: Record<string, number>
    try {
      after = await counts(restored)
    } finally {
      await restored.end()
    }
    const before = await counts(admin)
    const diffs = CHECKED_TABLES.filter(t => before[t] !== after[t]).map(t => `${t}: originale ${before[t]}, ripristinato ${after[t]}`)
    if (diffs.length > 0) {
      // A backup older than today may legitimately have fewer rows: the person reads the numbers.
      console.log(`Ripristino con differenze:\n- ${diffs.join('\n- ')}`)
      return false
    }
    console.log(`Ripristino riuscito: ${CHECKED_TABLES.map(t => `${t} ${after[t]}`).join(', ')}.`)
    return true
  } finally {
    await admin.unsafe(`drop database if exists ${name} with (force)`)
    await admin.end()
  }
}

main()
  .then(ok => process.exit(ok ? 0 : 1))
  .catch(e => {
    console.error('Prova di ripristino non riuscita:', e instanceof Error ? e.message : e)
    process.exit(1)
  })
