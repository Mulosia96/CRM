import { describe, expect, test } from 'vitest'
import { easter, italianOccasions, upcomingOccasions } from './occasions'

const ymd = (d: Date) => d.toISOString().slice(0, 10)
const dateOf = (year: number, key: string) => italianOccasions(year).find(o => o.key === key)?.date

describe('the Italian commercial dates', () => {
  test('Easter', () => {
    expect(ymd(easter(2026))).toBe('2026-04-05')
    expect(ymd(easter(2027))).toBe('2027-03-28')
    expect(ymd(easter(2025))).toBe('2025-04-20')
  })

  test('the moving ones: Mother’s day, Black Friday, Carnival', () => {
    expect(dateOf(2026, 'festa-mamma')).toBe('2026-05-10')
    expect(dateOf(2026, 'black-friday')).toBe('2026-11-27')
    expect(dateOf(2027, 'black-friday')).toBe('2027-11-26')
    expect(dateOf(2026, 'cyber-monday')).toBe('2026-11-30')
    expect(dateOf(2026, 'carnevale')).toBe('2026-02-17')
  })

  test('the fixed ones, in order of the year', () => {
    const all = italianOccasions(2026)
    expect(all.find(o => o.key === 'san-valentino')?.date).toBe('2026-02-14')
    expect(all.map(o => o.date)).toEqual([...all.map(o => o.date)].sort())
  })
})

describe('the next occasions', () => {
  test('Black Friday comes in at 21 days, then counts down', () => {
    expect(upcomingOccasions([], '2026-11-05').find(o => o.name === 'Black Friday')).toBeUndefined()
    expect(upcomingOccasions([], '2026-11-06').find(o => o.name === 'Black Friday')).toMatchObject({ date: '2026-11-27', daysLeft: 21 })
    expect(upcomingOccasions([], '2026-11-07').find(o => o.name === 'Black Friday')).toMatchObject({ daysLeft: 20 })
  })

  test('a recurring date of the business shows from 21 days before, also across the new year', () => {
    const own = [
      { name: 'Anniversario', month: 11, day: 15 },
      { name: 'Apertura', month: 1, day: 3 },
    ]
    expect(upcomingOccasions(own, '2026-10-24').map(o => o.name)).not.toContain('Anniversario')
    expect(upcomingOccasions(own, '2026-10-25').find(o => o.name === 'Anniversario')).toMatchObject({ date: '2026-11-15', daysLeft: 21 })
    expect(upcomingOccasions(own, '2026-12-20').find(o => o.name === 'Apertura')).toMatchObject({ date: '2027-01-03', daysLeft: 14 })
  })

  test('sorted by how soon, today included', () => {
    const r = upcomingOccasions([], '2026-12-24')
    expect(r[0]).toMatchObject({ name: 'Vigilia di Natale', daysLeft: 0 })
    expect(r.map(o => o.daysLeft)).toEqual([...r.map(o => o.daysLeft)].sort((a, b) => a - b))
  })

  test('29 February of the business in a year without it falls on the 28th', () => {
    expect(upcomingOccasions([{ name: 'Festa', month: 2, day: 29 }], '2027-02-20')[0]).toMatchObject({ date: '2027-02-28' })
  })
})
