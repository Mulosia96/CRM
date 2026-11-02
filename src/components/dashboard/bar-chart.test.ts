import { describe, expect, test } from 'vitest'
import { barScale } from './bar-chart'

describe('barScale', () => {
  test('heights proportional to the largest value', () => expect(barScale([0, 5, 10], 100)).toEqual([0, 50, 100]))
  test('a tiny value still shows at least 2 px', () => expect(barScale([1, 1000], 100)).toEqual([2, 100]))
  test('all zeros stay flat', () => expect(barScale([0, 0], 100)).toEqual([0, 0]))
})
