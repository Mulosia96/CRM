import { describe, expect, test } from 'vitest'
import type { ReportResult } from './run'
import { reportSheet } from './sheet'
import type { ReportSpec } from './spec'

const base: ReportResult = { unit: 'euro', measureLabel: 'Totale', splits: [], rows: [], truncated: false, additive: true }

describe('the sheet of a report', () => {
  test('one row per group, the value formatted as euro', () => {
    const spec: ReportSpec = { source: 'orders', measure: { op: 'sum', field: 'total' }, split: [{ field: 'channel' }], chart: { type: 'bar' } }
    const s = reportSheet('Vendite', spec, {
      ...base,
      splits: [{ label: 'Canale' }],
      rows: [
        { keys: ['banco'], labels: ['Banco'], value: 120.5 },
        { keys: ['sito'], labels: ['Sito'], value: 80 },
      ],
    })
    expect(s.headers).toEqual(['Canale', 'Totale'])
    expect(s.rows).toEqual([
      ['Banco', 120.5],
      ['Sito', 80],
    ])
    expect(s.formats).toEqual([null, 'euro'])
  })

  test('a pivot keeps rows, columns and totals', () => {
    const spec: ReportSpec = {
      source: 'contacts',
      measure: { op: 'count' },
      split: [{ field: 'region' }, { field: 'source' }],
      chart: { type: 'pivot' },
    }
    const s = reportSheet('Clienti', spec, {
      ...base,
      unit: 'count',
      splits: [{ label: 'Regione' }, { label: 'Origine' }],
      rows: [
        { keys: ['SAR', 'manual'], labels: ['Sardegna', 'A mano'], value: 3 },
        { keys: ['SAR', 'form'], labels: ['Sardegna', 'Modulo'], value: 1 },
        { keys: ['LAZ', 'manual'], labels: ['Lazio', 'A mano'], value: 2 },
      ],
    })
    expect(s.headers).toEqual(['Regione / Origine', 'A mano', 'Modulo', 'Totale'])
    expect(s.rows).toEqual([
      ['Sardegna', 3, 1, 4],
      ['Lazio', 2, null, 2],
      ['Totale', 5, 1, 6],
    ])
    expect(s.boldLastRow).toBe(true)
  })

  test('a single number with the period before', () => {
    const spec: ReportSpec = { source: 'orders', measure: { op: 'sum', field: 'total' }, split: [], period: { preset: '30g' }, chart: { type: 'number' } }
    const s = reportSheet('Venduto', spec, { ...base, rows: [{ keys: [], labels: [], value: 276 }], previous: 316 })
    expect(s.rows).toEqual([
      ['Totale', 276],
      ['Periodo prima', 316],
    ])
  })
})
