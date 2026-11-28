import ExcelJS from 'exceljs'
import { beforeEach, describe, expect, test } from 'vitest'
import { adminDb } from '@/db/admin'
import { auditLog, contacts } from '@/db/schema'
import { grantFor } from '@/features/members/permissions'
import { addTileFor, createDashboardFor } from '@/features/reports/dashboards'
import { exportDashboardFor, exportReportFor } from '@/features/reports/export'
import { saveReportFor } from '@/features/reports/service'
import type { ReportSpec } from '@/features/reports/spec'
import { createTestAccount, createTestUser, resetDb } from './helpers'

let accountId: string
let userId: string
const owner = () => ({ userId, accountId, role: grantFor('titolare') })

const byCity: ReportSpec = { source: 'contacts', measure: { op: 'count' }, split: [{ field: 'city' }], chart: { type: 'bar' } }

async function read(bytes: Uint8Array) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(Buffer.from(bytes) as never)
  return wb.worksheets.map(ws => ({
    name: ws.name,
    rows: ws
      .getSheetValues()
      .slice(1)
      .map(r => (r as unknown[]).slice(1)),
  }))
}

beforeEach(async () => {
  await resetDb()
  userId = (await createTestUser()).userId
  accountId = (await createTestAccount(userId)).accountId
  await adminDb.insert(contacts).values([
    { accountId, firstName: 'Anna', address: { city: 'Cagliari' } },
    { accountId, firstName: 'Bruno', address: { city: 'Cagliari' } },
    { accountId, firstName: 'Carla', address: { city: 'Sassari' } },
  ])
})

describe('Excel', () => {
  test('a report: one row per group, recorded among the exports', async () => {
    const r = await exportReportFor(owner(), byCity, 'Persone per città')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.filename).toMatch(/^persone-per-citta-\d{4}-\d{2}-\d{2}\.xlsx$/)
    const [sheet] = await read(r.data.bytes)
    expect(sheet.name).toBe('Persone per città')
    expect(sheet.rows).toEqual([
      ['Città', 'Persone'],
      ['Cagliari', 2],
      ['Sassari', 1],
    ])
    const log = await adminDb.select().from(auditLog)
    expect(log.some(l => l.action === 'export' && (l.details as { object?: string }).object === 'report')).toBe(true)
  })

  test('only with the export permission', async () => {
    const r = await exportReportFor({ ...owner(), role: grantFor('collaboratore') }, byCity, 'x')
    expect(r.ok).toBe(false)
  })

  test('a dashboard: one sheet per tile', async () => {
    const d = await createDashboardFor(owner(), { name: 'Clienti' })
    const id = d.ok ? d.data.id : ''
    for (const name of ['Per città', 'Per città']) {
      const rep = await saveReportFor(owner(), null, { name, spec: byCity })
      await addTileFor(owner(), id, rep.ok ? rep.data.id : '')
    }
    const r = await exportDashboardFor(owner(), id)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect((await read(r.data.bytes)).map(s => s.name)).toEqual(['Per città', 'Per città 2'])
  })
})
