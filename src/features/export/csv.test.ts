import { describe, expect, test } from 'vitest'
import { escapeCsvCell, toCsv } from './csv'

describe('escapeCsvCell', () => {
  test.each([
    ['=HYPERLINK("http://x")', `'=HYPERLINK("http://x")`],
    ['@SUM(A1)', `'@SUM(A1)`],
    ['-2+3', `'-2+3`],
    ['+393451234567', '+393451234567'],
    ['+39 345 123 4567', '+39 345 123 4567'],
    ['-12.5', '-12.5'],
    ['\tciao', `'\tciao`],
    ['Mario', 'Mario'],
    ['', ''],
  ])('escapeCsvCell(%s)', (input, output) => expect(escapeCsvCell(input)).toBe(output))
})

describe('toCsv', () => {
  test('uses ; , BOM and CRLF', () => {
    const out = toCsv(['Nome', 'Città'], [['Mario', 'Milano']])
    expect(out).toBe('﻿Nome;Città\r\nMario;Milano\r\n')
  })

  test('quotes values containing ; or quotes or new lines', () => {
    const out = toCsv(['A'], [['uno;due'], ['dice "ciao"'], ['riga\nnuova']])
    expect(out).toBe('﻿A\r\n"uno;due"\r\n"dice ""ciao"""\r\n"riga\nnuova"\r\n')
  })

  test('formula-like values are neutralized inside the file', () => {
    expect(toCsv(['A'], [['=1+1']])).toBe("﻿A\r\n'=1+1\r\n")
  })
})
