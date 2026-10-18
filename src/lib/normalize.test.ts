import { describe, expect, test } from 'vitest'
import { normalizeEmail, normalizePhone, parseItalianDate } from './normalize'

describe('normalizePhone', () => {
  test.each([['345 123 4567'], ['+39 345 1234567'], ['0039 3451234567'], ['3451234567'], ['345-123.4567']])('mobile %s → +393451234567', raw =>
    expect(normalizePhone(raw)).toBe('+393451234567'))
  test('landline 02 1234567 → +39021234567', () => expect(normalizePhone('02 1234567')).toBe('+39021234567'))
  test('foreign number keeps its prefix', () => expect(normalizePhone('+41 44 668 18 00')).toBe('+41446681800'))
  test('garbage phone → null', () => expect(normalizePhone('ciao')).toBeNull())
  test('empty → null', () => {
    expect(normalizePhone('')).toBeNull()
    expect(normalizePhone(null)).toBeNull()
  })
})

describe('normalizeEmail', () => {
  test('email trimmed and lowercased', () => expect(normalizeEmail(' Mario@Gmail.com ')).toBe('mario@gmail.com'))
  test('without @ → null', () => expect(normalizeEmail('mario.gmail.com')).toBeNull())
  test.each([['mario@'], ['@gmail.com'], ['mario@gmail'], ['ma rio@gmail.com']])('incomplete %s → null', raw => expect(normalizeEmail(raw)).toBeNull())
  test('empty → null', () => expect(normalizeEmail('   ')).toBeNull())
})

describe('parseItalianDate', () => {
  test('parseItalianDate 05/03/1990', () => expect(parseItalianDate('05/03/1990')).toBe('1990-03-05'))
  test.each([['5-3-1990'], ['05.03.1990'], ['1990-03-05']])('accepts %s', raw => expect(parseItalianDate(raw)).toBe('1990-03-05'))
  test('parseItalianDate rejects 31/02/2020', () => expect(parseItalianDate('31/02/2020')).toBeNull())
  test('rejects text', () => expect(parseItalianDate('ieri')).toBeNull())
})
