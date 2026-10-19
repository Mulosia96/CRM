// Shared pieces of scripts/backup.ts and scripts/restore-check.ts.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { config as loadEnv } from 'dotenv'

loadEnv({ path: '.env.local', quiet: true })

/** Backups are kept 8 weeks in the external archive. */
export const KEEP_WEEKS = 8

/** Tables whose rows restore-check compares with the original. */
export const CHECKED_TABLES = ['accounts', 'contacts', 'companies', 'orders', 'loyalty_ledger'] as const

/** Keys of the backups in the archive older than KEEP_WEEKS (other files are never touched). */
export function expiredBackups(objects: { key: string; lastModified: Date }[], now = new Date(), weeks = KEEP_WEEKS): string[] {
  const limit = now.getTime() - weeks * 7 * 86_400_000
  return objects.filter(o => /^backup-.*\.dump$/.test(o.key) && o.lastModified.getTime() < limit).map(o => o.key)
}

export function required(name: string): string {
  const v = process.env[name]
  if (!v) {
    console.error(`Manca la variabile ${name}.`)
    process.exit(1)
  }
  return v
}

/**
 * Connection string the Postgres tools use. Usually DATABASE_URL; BACKUP_DB_URL when the tools
 * run elsewhere (for example inside the local Docker container, which sees the database on 5432).
 */
export function toolUrl(database?: string): string {
  const url = new URL(process.env.BACKUP_DB_URL || required('DATABASE_URL'))
  if (database) url.pathname = `/${database}`
  return url.toString()
}

export function hostUrl(database?: string): string {
  const url = new URL(required('DATABASE_URL'))
  if (database) url.pathname = `/${database}`
  return url.toString()
}

/** "pg_dump" or a full command such as "docker exec -i supabase_db_CRM pg_dump". */
function command(spec: string): [string, string[]] {
  const [cmd, ...args] = spec.trim().split(/\s+/)
  return [cmd, args]
}

/**
 * Runs a Postgres tool with stdout into a file and/or stdin from a file (so it works the same
 * with a local binary and inside Docker). Resolves with the exit code; stderr is collected.
 */
export function runTool(spec: string, args: string[], io: { stdoutTo?: string; stdinFrom?: string }): Promise<{ code: number; stderr: string }> {
  const [cmd, base] = command(spec)
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, [...base, ...args], { stdio: [io.stdinFrom ? 'pipe' : 'ignore', io.stdoutTo ? 'pipe' : 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr!.on('data', d => (stderr += d))
    child.on('error', reject)
    let written: Promise<void> = Promise.resolve()
    if (io.stdoutTo) {
      const out = fs.createWriteStream(io.stdoutTo)
      written = new Promise((ok, ko) => out.on('finish', ok).on('error', ko))
      child.stdout!.pipe(out)
    }
    if (io.stdinFrom) fs.createReadStream(io.stdinFrom).pipe(child.stdin!)
    child.on('close', async code => {
      await written
      resolve({ code: code ?? 1, stderr })
    })
  })
}

export function megabytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}
