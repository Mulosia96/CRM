import { describe, expect, test } from 'vitest'
import { grantFor } from '@/features/members/permissions'
import { sourceCatalog } from './catalog'
import { bandLabel, suggestChart, unitOf, validateSpec, type ReportSpec } from './spec'

const sales: ReportSpec = {
  source: 'orders',
  measure: { op: 'sum', field: 'total' },
  split: [{ field: 'ordered_at', grain: 'month' }],
  period: { preset: '12m' },
  chart: { type: 'line' },
}

const err = (input: unknown, ctx = {}) => {
  const r = validateSpec(input, ctx)
  return r.ok ? null : r.error
}

describe('validateSpec', () => {
  test('a good report passes', () => expect(err(sales)).toBeNull())

  test('fields that are not in the catalogue are refused', () => {
    expect(err({ ...sales, measure: { op: 'sum', field: 'password' } })).toBe('Campo da misurare non valido')
    expect(err({ ...sales, split: [{ field: 'contacts.id; drop table x', grain: 'month' }] })).toBe('Divisione non valida')
    expect(err({ ...sales, source: 'auth_users' })).toBe('Il report non è scritto bene')
  })

  test('summing a text is refused', () =>
    expect(err({ ...sales, source: 'contacts', measure: { op: 'sum', field: 'city' }, split: [], chart: { type: 'number' } })).toContain('non è un numero'))

  test('dates need a grain, numbers need bands, bands grow', () => {
    expect(err({ ...sales, split: [{ field: 'ordered_at' }] })).toContain('per giorno')
    expect(err({ ...sales, split: [{ field: 'total' }], chart: { type: 'bar' } })).toContain('scrivi le fasce')
    expect(err({ ...sales, split: [{ field: 'total', bands: [50, 10] }], chart: { type: 'bar' } })).toBe('Le fasce devono crescere')
    expect(err({ ...sales, split: [{ field: 'channel', bands: [10] }], chart: { type: 'bar' } })).toContain('solo per i numeri')
    expect(err({ ...sales, split: [{ field: 'total', bands: [10, 50] }], chart: { type: 'bar' } })).toBeNull()
  })

  test('a segment or a list must be an id', () => {
    expect(err({ ...sales, filter: { segmentId: "x' or 1=1" } })).toBe('Il report non è scritto bene')
    expect(err({ ...sales, filter: { segmentId: '00000000-0000-4000-8000-000000000000' } })).toBeNull()
  })

  test('the chart must fit the data', () => {
    expect(err({ ...sales, chart: { type: 'number' } })).toContain('non si divide')
    expect(err({ ...sales, chart: { type: 'pivot' } })).toContain('due divisioni')
    expect(err({ ...sales, chart: { type: 'map' } })).toContain('per regione')
    expect(err({ ...sales, split: [{ field: 'person.region' }], chart: { type: 'map' } })).toBeNull()
    expect(err({ ...sales, split: [], chart: { type: 'bar' } })).toContain('almeno una divisione')
  })

  test('the role must see the source and the fields', () => {
    const cassa = grantFor('cassa')
    const marketing = grantFor('marketing')
    expect(err(sales, { role: marketing })).toBe('Il tuo ruolo non vede questi dati')
    expect(err(sales, { role: cassa })).toBeNull()
    const spent = { source: 'contacts', measure: { op: 'sum', field: 'spent' }, split: [], chart: { type: 'number' } }
    expect(err(spent, { role: marketing })).toBe('Il tuo ruolo non vede questi dati')
    expect(err(spent, { role: grantFor('titolare') })).toBeNull()
  })

  test('a source of a module switched off is refused', () => expect(err(sales, { modules: { orders: false } })).toBe('Il tuo ruolo non vede questi dati'))

  test('a period that ends before it starts is refused', () =>
    expect(err({ ...sales, period: { from: '2026-05-01', to: '2026-04-01' } })).toBe('Il periodo finisce prima di cominciare'))
})

describe('helpers', () => {
  const orders = sourceCatalog().find(s => s.key === 'orders')!
  test('suggested chart', () => {
    expect(suggestChart({ split: [] }, orders)).toBe('number')
    expect(suggestChart({ split: [{ field: 'ordered_at', grain: 'month' }] }, orders)).toBe('line')
    expect(suggestChart({ split: [{ field: 'person.region' }] }, orders)).toBe('map')
    expect(suggestChart({ split: [{ field: 'channel' }, { field: 'person.region' }] }, orders)).toBe('pivot')
    expect(suggestChart({ split: [{ field: 'channel' }] }, orders)).toBe('bar')
  })
  test('unit', () => {
    expect(unitOf(sales, orders)).toBe('euro')
    expect(unitOf({ ...sales, measure: { op: 'count' } }, orders)).toBe('count')
    expect(unitOf({ ...sales, measure: { ready: 'orders_per_customer' } }, orders)).toBe('number')
  })
  test('band labels', () => {
    expect(bandLabel([10000, 50000], 0, true)).toBe('meno di 10.000 €')
    expect(bandLabel([10000, 50000], 1, true)).toBe('10.000–50.000 €')
    expect(bandLabel([10000, 50000], 2, true)).toBe('50.000 € e oltre')
  })
})

describe('tappa 12: only and top', () => {
  const base = { source: 'events', measure: { op: 'count' }, split: [{ field: 'event' }], chart: { type: 'bar' } } as const
  test('"only" on a text or choice field, not on numbers or dates', () => {
    expect(validateSpec({ ...base, only: { field: 'event', values: ['Fiera'] } }).ok).toBe(true)
    expect(validateSpec({ ...base, only: { field: 'event_on', values: ['2026-01-01'] } }).ok).toBe(false)
    expect(validateSpec({ ...base, only: { field: 'inventato', values: ['x'] } }).ok).toBe(false)
  })
  test('"top" needs one division that is not a date, and a chart of groups', () => {
    expect(validateSpec({ ...base, top: 10 }).ok).toBe(true)
    expect(validateSpec({ ...base, top: 10, chart: { type: 'line' } }).ok).toBe(false)
    expect(validateSpec({ ...base, top: 10, split: [{ field: 'event_on', grain: 'month' }] }).ok).toBe(false)
    expect(validateSpec({ ...base, top: 10, split: [] , chart: { type: 'number' } }).ok).toBe(false)
    expect(validateSpec({ ...base, top: 51 }).ok).toBe(false)
  })
  test('a source made of two modules stays while one of them is on', () => {
    const spec = { source: 'products', measure: { op: 'count' }, split: [], chart: { type: 'number' } }
    expect(validateSpec(spec, { modules: { orders: false, sales: true } }).ok).toBe(true)
    expect(validateSpec(spec, { modules: { orders: false, sales: false } }).ok).toBe(false)
    expect(validateSpec({ ...spec, source: 'events' }, { modules: { events: false } }).ok).toBe(false)
  })
})
