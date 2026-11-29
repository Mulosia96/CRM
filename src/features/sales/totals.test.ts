import { describe, expect, test } from 'vitest'
import { lineNetCents, quoteTotals, toMilli } from './totals'

// Plan tappa 7, Review Focus 1: the sums of a quote.

describe('lines', () => {
  test('quantity × price − line discount, rounded to the cent', () => {
    expect(lineNetCents({ quantity: 2, unitPriceCents: 4000, vatRate: 22 })).toBe(8000)
    expect(lineNetCents({ quantity: '1,5', unitPriceCents: 4000, vatRate: 22 })).toBe(6000)
    expect(lineNetCents({ quantity: 3, unitPriceCents: 333, discountPercent: 10, vatRate: 22 })).toBe(899) // 899,1
    expect(lineNetCents({ quantity: 1, unitPriceCents: 1, discountPercent: 50, vatRate: 22 })).toBe(1) // 0,5 → 1
    expect(lineNetCents({ quantity: 1, unitPriceCents: 9999, discountPercent: 100, vatRate: 22 })).toBe(0)
    expect(lineNetCents({ quantity: '0,125', unitPriceCents: 1000, vatRate: 22 })).toBe(125)
  })

  test('bad quantities and discounts are refused', () => {
    expect(() => toMilli('1,2345')).toThrow()
    expect(() => toMilli('-1')).toThrow()
    expect(() => lineNetCents({ quantity: 1, unitPriceCents: 100, discountPercent: 101, vatRate: 22 })).toThrow()
  })
})

describe('the quote', () => {
  test('VAT per rate and the total is the sum of the parts', () => {
    const t = quoteTotals([
      { quantity: 1, unitPriceCents: 100000, vatRate: 22 },
      { quantity: 2, unitPriceCents: 5000, vatRate: 10 },
      { quantity: 1, unitPriceCents: 20000, vatRate: 0, vatNote: 'Esente art. 10 DPR 633/72' },
    ])
    expect(t.subtotalCents).toBe(130000)
    expect(t.byRate).toEqual([
      { rate: 22, taxableCents: 100000, vatCents: 22000, note: null },
      { rate: 10, taxableCents: 10000, vatCents: 1000, note: null },
      { rate: 0, taxableCents: 20000, vatCents: 0, note: 'Esente art. 10 DPR 633/72' },
    ])
    expect(t.totalCents).toBe(153000)
  })

  test('the discount on the whole quote is spread over the rates, and the parts add up', () => {
    const t = quoteTotals(
      [
        { quantity: 1, unitPriceCents: 333, vatRate: 22 },
        { quantity: 1, unitPriceCents: 333, vatRate: 10 },
        { quantity: 1, unitPriceCents: 334, vatRate: 4 },
      ],
      '10',
    )
    expect(t.discountCents).toBe(100)
    expect(t.byRate.reduce((s, r) => s + r.taxableCents, 0)).toBe(900)
    expect(t.taxableCents + t.vatCents).toBe(t.totalCents)
    expect(t.subtotalCents - t.discountCents).toBe(t.taxableCents)
  })

  test('discount 100%, lines at zero, no lines', () => {
    expect(quoteTotals([{ quantity: 1, unitPriceCents: 5000, vatRate: 22 }], 100).totalCents).toBe(0)
    expect(quoteTotals([{ quantity: 3, unitPriceCents: 0, vatRate: 22 }]).totalCents).toBe(0)
    expect(quoteTotals([])).toMatchObject({ subtotalCents: 0, totalCents: 0, byRate: [] })
  })

  test('200 lines: exact cents, no floating point drift', () => {
    const lines = Array.from({ length: 200 }, (_, i) => ({
      quantity: '1,333',
      unitPriceCents: 1999 + i,
      discountPercent: '7,5',
      vatRate: (i % 2 ? 22 : 10) as 22 | 10,
    }))
    const t = quoteTotals(lines, '3,33')
    expect(t.lines.reduce((s, l) => s + l.netCents, 0)).toBe(t.subtotalCents)
    expect(t.subtotalCents - t.discountCents).toBe(t.taxableCents)
    expect(t.taxableCents + t.vatCents).toBe(t.totalCents)
    for (const r of t.byRate) expect(Number.isInteger(r.vatCents) && Number.isInteger(r.taxableCents)).toBe(true)
  })
})
