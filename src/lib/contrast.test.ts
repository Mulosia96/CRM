import { describe, expect, test } from 'vitest'
import { contrastRatio } from './contrast'

describe('contrastRatio', () => {
  test('black on white is 21:1', () => expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 2))
  test('#777 on white is just under 4.5:1', () => expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2))
  test('order of the colours does not matter', () => expect(contrastRatio('#ffffff', '#5b45d6')).toBeCloseTo(contrastRatio('#5b45d6', '#ffffff'), 5))
  test('3-digit hex works', () => expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 2))
})
