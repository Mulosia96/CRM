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

/**
 * The restored database must keep the protections of the migrations: the points ledger stays
 * append-only for members, and connected sites keep their (narrow) rights.
 */
async function privilegeProblems(sql: postgres.Sql): Promise<string[]> {
  const [p] = await sql`
    select has_table_privilege('authenticated', 'public.loyalty_ledger', 'DELETE') as ledger_delete,
           has_table_privilege('authenticated', 'public.consents', 'UPDATE') as consents_update,
           has_table_privilege('crm_site', 'public.orders', 'INSERT') as site_orders,
           has_table_privilege('crm_site', 'public.site_keys', 'SELECT') as site_keys_read`
  const problems: string[] = []
  if (p.ledger_delete) problems.push('i membri potrebbero cancellare i movimenti dei punti')
  if (p.consents_update) problems.push('i membri potrebbero modificare i consensi')
  if (!p.site_orders) problems.push('i siti collegati non potrebbero più mandare ordini')
  if (p.site_keys_read) problems.push('i siti collegati potrebbero leggere le chiavi')
  return problems
}

/**
 * Errors of pg_restore that matter. The default privileges of Supabase's own roles cannot be set
 * by the postgres user, and every Supabase project already has them: those errors are expected.
 */
function unexpectedErrors(stderr: string): string[] {
  return stderr
    .split('\n')
    .filter(l => /error/i.test(l) && !/errors ignored on restore/i.test(l) && !l.includes('permission denied to change default privileges'))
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

    // Permissions are restored too: they are part of the protection of the data.
    const restore = await runTool(process.env.PG_RESTORE || 'pg_restore', ['--no-owner', `--dbname=${toolUrl(name)}`], { stdinFrom: file })
    const errors = unexpectedErrors(restore.stderr)
    if (restore.code !== 0 && errors.length > 0) {
      console.log(`Ripristino NON riuscito: pg_restore ha dato errori.\n${errors.join('\n')}`)
      return false
    }

    const restored = postgres(hostUrl(name), { prepare: false, max: 1 })
    let after: Record<string, number>
    let problems: string[]
    try {
      after = await counts(restored)
      problems = await privilegeProblems(restored)
    } finally {
      await restored.end()
    }
    if (problems.length > 0) {
      console.log(`Ripristino NON riuscito: permessi sbagliati nel database ripristinato:\n- ${problems.join('\n- ')}`)
      return false
    }
    console.log('Permessi ripristinati: registro punti e consensi solo in aggiunta, diritti dei siti collegati.')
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
