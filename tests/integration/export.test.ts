import { beforeEach, expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import JSZip from 'jszip'
import { adminDb } from '@/db/admin'
import { auditLog } from '@/db/schema'
import { createContactFor } from '@/features/contacts/service'
import { buildAccountExportFor, exportListFor } from '@/features/export/service'
import type { ServiceCtx } from '@/lib/service-ctx'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let ctx: ServiceCtx

beforeEach(async () => {
  await resetDb()
  const u = await createTestUser()
  ctx = { userId: u.userId, accountId: (await createTestAccount(u.userId)).accountId, role: 'owner' }
  await createContactFor(ctx, { firstName: 'Anna', email: 'anna@example.it', address: { city: 'Milano' } })
  await createContactFor(ctx, { firstName: 'Bruno', email: 'bruno@example.it', address: { city: 'Roma' } })
})

test('collaborator cannot export', async () => {
  const r = await exportListFor({ ...ctx, role: 'collaborator' }, { object: 'contact', format: 'csv' })
  expect(r).toMatchObject({ ok: false, code: 'forbidden' })
})

test('export respects the filter', async () => {
  const r = await exportListFor(ctx, {
    object: 'contact',
    format: 'csv',
    filter: { match: 'all', conditions: [{ field: 'address.city', op: 'eq', value: 'Milano' }] },
  })
  if (!r.ok) throw new Error(r.error)
  const text = new TextDecoder().decode(r.data.bytes)
  expect(text).toContain('Anna')
  expect(text).not.toContain('Bruno')
  expect(r.data.filename).toMatch(/^contatti-\d{4}-\d{2}-\d{2}\.csv$/)
})

test('chosen columns only', async () => {
  const r = await exportListFor(ctx, { object: 'contact', format: 'csv', columns: ['name', 'email'] })
  if (!r.ok) throw new Error(r.error)
  // ignoreBOM keeps the BOM in the decoded text, so the test sees the file as Excel does.
  const firstLine = new TextDecoder('utf-8', { ignoreBOM: true }).decode(r.data.bytes).split('\r\n')[0]
  expect(firstLine).toBe('﻿Nome;Email')
})

test('every export leaves a line in the audit log', async () => {
  await exportListFor(ctx, { object: 'contact', format: 'xlsx' })
  const rows = await adminDb.select().from(auditLog).where(eq(auditLog.accountId, ctx.accountId))
  expect(rows).toEqual([expect.objectContaining({ action: 'export', details: expect.objectContaining({ object: 'contact', rows: 2 }) })])
})

test('account zip has persone.csv and LEGGIMI.txt and no rows of other accounts', async () => {
  const other = await createTestUser()
  const otherCtx: ServiceCtx = { userId: other.userId, accountId: (await createTestAccount(other.userId)).accountId, role: 'owner' }
  await createContactFor(otherCtx, { firstName: 'Estraneo' })
  const r = await buildAccountExportFor(ctx)
  if (!r.ok) throw new Error(r.error)
  const zip = await JSZip.loadAsync(r.data.bytes)
  expect(Object.keys(zip.files)).toEqual(expect.arrayContaining(['persone.csv', 'aziende.csv', 'LEGGIMI.txt']))
  const people = await zip.file('persone.csv')!.async('string')
  expect(people).toContain('Anna')
  expect(people).not.toContain('Estraneo')
})
