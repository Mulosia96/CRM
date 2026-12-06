import { describe, expect, it } from 'vitest'
import { formatVat, italianVatValid, normalizeVat, vatProblem } from './vat'

describe('partita IVA', () => {
  it('controlla la cifra di controllo italiana', () => {
    expect(italianVatValid('01234567897')).toBe(true)
    expect(italianVatValid('00743110157')).toBe(true)
    expect(italianVatValid('01234567890')).toBe(false)
    expect(italianVatValid('00000000000')).toBe(false)
    expect(italianVatValid('1234567890')).toBe(false)
  })

  it('toglie spazi, punti e il prefisso del Paese', () => {
    expect(normalizeVat(' it 0123 456 7897 ', 'IT')).toBe('01234567897')
    expect(normalizeVat('DE 123.456.789', 'DE')).toBe('123456789')
    expect(normalizeVat('GR123456789', 'EL')).toBe('123456789')
  })

  it('dice cosa non va', () => {
    expect(vatProblem('', 'IT')).toBe('Scrivi la partita IVA')
    expect(vatProblem('123', 'IT')).toMatch(/11 cifre/)
    expect(vatProblem('01234567890', 'IT')).toMatch(/non è valida/)
    expect(vatProblem('01234567897', 'IT')).toBeNull()
    expect(vatProblem('123456789', 'DE')).toBeNull()
    expect(vatProblem('12345678', 'DE')).toMatch(/formato/)
    expect(vatProblem('CHE123456789', 'CH')).toBeNull()
    expect(vatProblem('A!', 'US')).toMatch(/lettere e cifre/)
  })

  it('mostra il prefisso per le aziende estere', () => {
    expect(formatVat('01234567897', 'IT')).toBe('01234567897')
    expect(formatVat('123456789', 'DE')).toBe('DE123456789')
    expect(formatVat(null, 'DE')).toBe('')
  })
})
