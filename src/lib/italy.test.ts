import { describe, expect, test } from 'vitest'
import { PROVINCES, provinceCode, regionOf, REGIONS } from './italy'

describe('provinces and regions', () => {
  test('107 provinces, every region has at least one', () => {
    expect(PROVINCES).toHaveLength(107)
    expect(new Set(PROVINCES.map(p => p[0])).size).toBe(107)
    for (const r of REGIONS) expect(PROVINCES.some(p => p[2] === r)).toBe(true)
  })

  test('a province however it is written', () => {
    for (const s of ['mi', 'MI', 'Milano', 'MILANO', ' milano ']) expect(provinceCode(s)).toBe('MI')
    expect(provinceCode('Forlì-Cesena')).toBe('FC')
    expect(provinceCode('Forli Cesena')).toBe('FC')
    expect(provinceCode("L'Aquila")).toBe('AQ')
    expect(provinceCode('Monza')).toBe('MB')
    expect(provinceCode('Reggio Calabria')).toBe('RC')
    expect(provinceCode('Reggio Emilia')).toBe('RE')
  })

  test('unknown or empty is null', () => {
    expect(provinceCode('Atlantide')).toBeNull()
    expect(provinceCode('')).toBeNull()
    expect(provinceCode(null)).toBeNull()
  })

  test('the region comes from the province', () => {
    expect(regionOf('MI')).toBe('Lombardia')
    expect(regionOf('BZ')).toBe('Trentino-Alto Adige')
    expect(regionOf('XX')).toBeNull()
  })
})
