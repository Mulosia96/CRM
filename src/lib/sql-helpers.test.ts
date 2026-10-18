import { expect, test } from 'vitest'
import { escapeLike } from './sql-helpers'

test('escapes % _ and backslash for LIKE patterns', () => {
  expect(escapeLike('50%')).toBe('50\\%')
  expect(escapeLike('a_b')).toBe('a\\_b')
  expect(escapeLike('c\\d')).toBe('c\\\\d')
  expect(escapeLike('Rossi')).toBe('Rossi')
})
