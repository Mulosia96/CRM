// Weekly external backup (design §6.3): pg_dump of the CRM data and logins, copied to an
// S3-compatible archive in the EU, keeping 8 weeks. Without the BACKUP_S3_* variables the file
// stays in ./backups (or BACKUP_DIR).  Usage:  npm run backup
import fs from 'node:fs'
import path from 'node:path'
import { DeleteObjectsCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { expiredBackups, megabytes, runTool, toolUrl } from './backup-lib'

const S3_VARS = ['BACKUP_S3_ENDPOINT', 'BACKUP_S3_REGION', 'BACKUP_S3_BUCKET', 'BACKUP_S3_ACCESS_KEY_ID', 'BACKUP_S3_SECRET_ACCESS_KEY'] as const

function today(): string {
  // Date of Rome, so the file name matches the day people see
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

async function upload(file: string, name: string) {
  const env = Object.fromEntries(S3_VARS.map(k => [k, process.env[k]!])) as Record<(typeof S3_VARS)[number], string>
  const s3 = new S3Client({
    endpoint: env.BACKUP_S3_ENDPOINT,
    region: env.BACKUP_S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: env.BACKUP_S3_ACCESS_KEY_ID, secretAccessKey: env.BACKUP_S3_SECRET_ACCESS_KEY },
  })
  await s3.send(new PutObjectCommand({ Bucket: env.BACKUP_S3_BUCKET, Key: name, Body: fs.readFileSync(file), ContentType: 'application/octet-stream' }))
  console.log(`Caricato nell'archivio: ${env.BACKUP_S3_BUCKET}/${name}`)

  const listed = await s3.send(new ListObjectsV2Command({ Bucket: env.BACKUP_S3_BUCKET, Prefix: 'backup-' }))
  const old = expiredBackups((listed.Contents ?? []).map(o => ({ key: o.Key ?? '', lastModified: o.LastModified ?? new Date() })))
  if (old.length > 0) {
    await s3.send(new DeleteObjectsCommand({ Bucket: env.BACKUP_S3_BUCKET, Delete: { Objects: old.map(Key => ({ Key })) } }))
    console.log(`Cancellati ${old.length} backup più vecchi di 8 settimane: ${old.join(', ')}`)
  }
}

async function main() {
  const dir = process.env.BACKUP_DIR || 'backups'
  fs.mkdirSync(dir, { recursive: true })
  const name = `backup-${today()}.dump`
  const file = path.join(dir, name)
  // public = CRM data, drizzle = which migrations ran, auth = logins (the data points at them).
  // Privileges stay in: grants and revokes (append-only ledger, rights of connected sites) protect the data.
  const args = ['--format=custom', '--no-owner', '--schema=public', '--schema=drizzle', '--schema=auth', `--dbname=${toolUrl()}`]
  const dump = await runTool(process.env.PG_DUMP || 'pg_dump', args, { stdoutTo: file })
  if (dump.code !== 0) {
    fs.rmSync(file, { force: true })
    console.error(`Backup non riuscito:\n${dump.stderr}`)
    process.exit(1)
  }
  console.log(`Backup salvato: ${file} (${megabytes(fs.statSync(file).size)})`)

  if (S3_VARS.every(k => process.env[k])) await upload(file, name)
  else console.log('Variabili BACKUP_S3_* non impostate: il backup resta solo in questa cartella.')
}

main().catch(e => {
  console.error('Backup non riuscito:', e instanceof Error ? e.message : e)
  process.exit(1)
})
