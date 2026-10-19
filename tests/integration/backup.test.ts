import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { contacts, orders } from '@/db/schema'
import { expiredBackups } from '../../scripts/backup-lib'
import { createTestAccount, createTestUser, resetDb } from './helpers'

// Local database in Docker: the Postgres tools run inside the container, which sees the
// database on its own port 5432.
const DOCKER = 'docker exec -i supabase_db_CRM'
const INSIDE_URL = 'postgresql://postgres:postgres@127.0.0.1:5432/postgres'

function run(script: string, args: string[], env: Record<string, string>) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('BACKUP_S3_')))
  return spawnSync(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), script, ...args], {
    env: { ...clean, ...env } as NodeJS.ProcessEnv,
    encoding: 'utf8',
    timeout: 120_000,
  })
}

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  const { accountId } = await createTestAccount(u.userId)
  const [c] = await adminDb.insert(contacts).values({ accountId, firstName: 'Anna' }).returning({ id: contacts.id })
  await adminDb.insert(orders).values({ accountId, contactId: c.id, channel: 'banco', status: 'completed', totalCents: 1000, paidCents: 1000 })
})

describe('backup', () => {
  test('backup without S3 saves a local dump; restore-check restores it and the counts match', { timeout: 240_000 }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-backup-'))
    try {
      const backup = run('scripts/backup.ts', [], { PG_DUMP: `${DOCKER} pg_dump`, BACKUP_DB_URL: INSIDE_URL, BACKUP_DIR: dir })
      expect(backup.status, backup.stderr).toBe(0)
      const files = fs.readdirSync(dir)
      expect(files).toHaveLength(1)
      expect(files[0]).toMatch(/^backup-\d{4}-\d{2}-\d{2}\.dump$/)
      expect(backup.stdout).toContain(files[0])

      const check = run('scripts/restore-check.ts', ['--file', path.join(dir, files[0])], { PG_RESTORE: `${DOCKER} pg_restore`, BACKUP_DB_URL: INSIDE_URL })
      expect(check.status, check.stdout + check.stderr).toBe(0)
      expect(check.stdout).toContain('Ripristino riuscito')
      // permissions travel with the backup: append-only ledger, grants of the site role
      expect(check.stdout).toContain('Permessi ripristinati')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test('restore-check of a broken file fails with code 1', { timeout: 120_000 }, async () => {
    const file = path.join(os.tmpdir(), `rotto-${Date.now()}.dump`)
    fs.writeFileSync(file, 'non è un backup')
    try {
      const check = run('scripts/restore-check.ts', ['--file', file], { PG_RESTORE: `${DOCKER} pg_restore`, BACKUP_DB_URL: INSIDE_URL })
      expect(check.status).toBe(1)
      expect(check.stdout).not.toContain('Ripristino riuscito')
    } finally {
      fs.rmSync(file, { force: true })
    }
  })

  test('backups older than 8 weeks are the ones to delete', () => {
    const now = new Date('2026-10-19T02:00:00Z')
    const weeksAgo = (w: number) => new Date(now.getTime() - w * 7 * 86_400_000)
    expect(
      expiredBackups(
        [
          { key: 'backup-new.dump', lastModified: weeksAgo(1) },
          { key: 'backup-7w.dump', lastModified: weeksAgo(7.9) },
          { key: 'backup-9w.dump', lastModified: weeksAgo(9) },
          { key: 'altro.txt', lastModified: weeksAgo(20) },
        ],
        now,
      ),
    ).toEqual(['backup-9w.dump'])
  })
})
