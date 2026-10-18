import { expect, test } from 'vitest'
import { formatEuro, parseEuroToCents } from './money'

test.each([
  ['12,5', 1250],
  ['12.50', 1250],
  ['€ 12', 1200],
  ['12 €', 1200],
  ['1.234,56', 123456],
  ['1234.5', 123450],
  ['0', 0],
  [7.25, 725],
])('parseEuroToCents(%s)', (input, cents) => expect(parseEuroToCents(input)).toBe(cents))

test.each([['-3'], ['dieci'], [''], ['1,234,5'], [-1]])('parseEuroToCents(%s) → null', input => expect(parseEuroToCents(input)).toBeNull())

test('formatEuro', () => expect(formatEuro(123456).replace(/\s/g, ' ')).toBe('1.234,56 €'))
test('formatEuro zero', () => expect(formatEuro(0).replace(/\s/g, ' ')).toBe('0,00 €'))
