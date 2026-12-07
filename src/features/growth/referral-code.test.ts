import { describe, expect, test } from 'vitest'
import { cleanCode, makeCode } from './referral-code'

describe('codici del passaparola (tappa 17)', () => {
  test('first name without accents and four easy characters', () => {
    expect(makeCode('Niccolò', () => 0)).toBe('NICCOLO-AAAA')
    expect(makeCode(null, () => 1)).toBe('AMICO-BBBB')
    expect(makeCode('Jo', () => 0)).toMatch(/^[A-Z0-9-]{4,40}$/)
  })

  test('what the site sends is cleaned, or refused', () => {
    expect(cleanCode(' mario-7k3p ')).toBe('MARIO-7K3P')
    expect(cleanCode('<script>')).toBeNull()
    expect(cleanCode(42)).toBeNull()
  })
})
