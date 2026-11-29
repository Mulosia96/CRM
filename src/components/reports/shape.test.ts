import { describe as group, expect, test } from 'vitest'
import { describe, formatValue, mapClasses, niceScale, slices, toPivot, toSeries, type Row } from './shape'

const row = (k0: string, k1: string | null, value: number): Row => ({ keys: k1 === null ? [k0] : [k0, k1], labels: k1 === null ? [k0] : [k0, k1], value })

group('formatting', () => {
  test('values', () => {
    expect(formatValue(12400, 'euro')).toBe('12.400\u00a0€')
    expect(formatValue(12.5, 'euro')).toBe('12,50\u00a0€')
    expect(formatValue(3.456, 'percent')).toBe('3,5%')
    expect(formatValue(1250, 'count')).toBe('1.250')
  })
  test('nice scale', () => {
    expect(niceScale(87)).toEqual({ min: 0, max: 100, ticks: [0, 25, 50, 75, 100] })
    expect(niceScale(0)).toEqual({ min: 0, max: 1, ticks: [0, 1] })
    expect(niceScale(10, -10).min).toBeLessThan(0)
  })
})

group('pie', () => {
  test('the 7 largest, the rest in Altro', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(`v${i}`, null, i + 1))
    const s = slices(rows)
    expect(s).toHaveLength(8)
    expect(s[0]).toMatchObject({ label: 'v9', value: 10 })
    expect(s[7]).toEqual({ label: 'Altro', value: 1 + 2 + 3, keys: null })
  })
})

group('series', () => {
  test('two divisions: categories in order, series by size, the rest in Altro', () => {
    const rows: Row[] = []
    for (const m of ['gen', 'feb']) for (let i = 0; i < 9; i++) rows.push(row(m, `s${i}`, i + 1))
    const s = toSeries(rows, true)
    expect(s.categories).toEqual(['gen', 'feb'])
    expect(s.series).toHaveLength(8)
    expect(s.series[0].name).toBe('s8')
    expect(s.series[7]).toEqual({ name: 'Altro', values: [3, 3], other: true })
  })
  test('averages are not added up: the extra series are left out', () => {
    const rows = Array.from({ length: 9 }, (_, i) => row('gen', `s${i}`, i + 1))
    const s = toSeries(rows, false)
    expect(s.series).toHaveLength(7)
    expect(s.dropped).toBe(2)
  })
})

group('pivot', () => {
  test('cells and totals', () => {
    const p = toPivot([row('a', 'x', 1), row('a', 'y', 2), row('b', 'x', 3)], true)
    expect(p.rowLabels).toEqual(['a', 'b'])
    expect(p.colLabels).toEqual(['x', 'y'])
    expect(p.cells).toEqual([
      [1, 2],
      [3, null],
    ])
    expect(p.rowTotals).toEqual([3, 3])
    expect(p.colTotals).toEqual([4, 2])
    expect(p.total).toBe(6)
  })
  test('no totals for averages; at most 50 columns', () => {
    const rows = Array.from({ length: 60 }, (_, i) => row('a', `c${i}`, 1))
    const p = toPivot(rows, false)
    expect(p.total).toBeNull()
    expect(p.colLabels).toHaveLength(50)
    expect(p.droppedCols).toBe(10)
  })
})

group('map and words', () => {
  test('five classes, 0 for no data', () => {
    const m = mapClasses([10, 50, 100])
    expect(m.classOf(undefined)).toBe(0)
    expect(m.classOf(10)).toBe(1)
    expect(m.classOf(100)).toBe(5)
  })
  test('a sentence for screen readers', () => {
    const data = {
      unit: 'euro' as const,
      measureLabel: 'Totale',
      splits: [{ label: 'Mese', time: 'month' }],
      rows: [row('gen', null, 10), row('feb', null, 10), row('mar', null, 30), row('apr', null, 40)],
      additive: true,
    }
    expect(describe(data, 'Vendite')).toBe('Vendite, per mese, in crescita. Il valore più alto è apr con 40,00\u00a0€.')
  })
})
