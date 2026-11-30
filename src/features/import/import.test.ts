import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { analyzeRows } from './analyze'
import { decodeText, detectDelimiter } from './decode'
import { suggestColumnMapping } from './mapping'
import { parseFile } from './parse'

const fixture = (name: string) => new Uint8Array(readFileSync(path.join(process.cwd(), 'tests', 'fixtures', name)))

describe('reading files', () => {
  test('decodes windows-1252 with BOM-less Excel export', async () => {
    const { rows } = await parseFile('excel-it-1252.csv', fixture('excel-it-1252.csv'))
    expect(rows[0]).toContain('Niccolò')
    expect(rows[0]).toContain('Città di Castello')
  })

  test('detects semicolon delimiter', () => expect(detectDelimiter('Nome;Cognome;Telefono\nMario;Rossi;345')).toBe(';'))
  test('detects comma delimiter', () => expect(detectDelimiter('Nome,Cognome\nMario,Rossi')).toBe(','))

  test('strips UTF-8 BOM', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('Città')])
    expect(decodeText(bytes)).toBe('Città')
  })

  test('xlsx dates become ISO and numbers become text', async () => {
    const { headers, rows } = await parseFile('contatti.xlsx', fixture('contatti.xlsx'))
    expect(headers).toEqual(['Nome', 'Cognome', 'Email', 'Telefono', 'Compleanno'])
    expect(rows[0]).toEqual(['Anna', 'Gialli', 'anna@example.it', '3471112222', '1992-07-14'])
  })

  test('empty lines are dropped', async () => {
    const { rows } = await parseFile('x.csv', new TextEncoder().encode('Nome;Email\nAnna;a@b.it\n;\n\n'))
    expect(rows).toEqual([['Anna', 'a@b.it']])
  })

  test('files over 25.000 rows are refused', async () => {
    const big = 'Nome\n' + Array.from({ length: 25_001 }, (_, i) => `P${i}`).join('\n')
    await expect(parseFile('big.csv', new TextEncoder().encode(big))).rejects.toThrow(/25\.000/)
  })
})

describe('column mapping', () => {
  test('maps italian headers', () =>
    expect(suggestColumnMapping(['Nome', 'Cognome', 'E-mail', 'Cellulare', 'Città', 'P.IVA', 'Data di nascita'], [])).toEqual({
      Nome: 'first_name',
      Cognome: 'last_name',
      'E-mail': 'email',
      Cellulare: 'phone',
      Città: 'address.city',
      'P.IVA': 'vat_number',
      'Data di nascita': 'birth_date',
    }))

  test('unknown header is ignored, custom field label is recognized', () =>
    expect(suggestColumnMapping(['Colore preferito', 'Allergie'], [{ key: 'allergie', label: 'Allergie', type: 'text', options: [] }])).toEqual({
      'Colore preferito': 'ignore',
      Allergie: 'custom.allergie',
    }))

  test('company import maps ragione sociale to name', () =>
    expect(suggestColumnMapping(['Ragione sociale', 'Sito web'], [], 'company')).toEqual({ 'Ragione sociale': 'name', 'Sito web': 'website' }))
})

describe('analyzeRows', () => {
  test('row errors reported with excel row numbers', async () => {
    const { headers, rows } = await parseFile('excel-it-1252.csv', fixture('excel-it-1252.csv'))
    const r = analyzeRows('contact', headers, rows, suggestColumnMapping(headers, []), [])
    expect(r.errors).toEqual([{ row: 3, messages: expect.arrayContaining(['L’email non è valida']) }])
  })

  test('in-file duplicates by phone across formats', async () => {
    const { headers, rows } = await parseFile('excel-it-1252.csv', fixture('excel-it-1252.csv'))
    const r = analyzeRows('contact', headers, rows, suggestColumnMapping(headers, []), [])
    expect(r.duplicatesInFile).toEqual([{ rows: [2, 4], matchedOn: 'phone' }])
  })

  test('full name is split at the first word, tags split on comma', () => {
    const r = analyzeRows('contact', ['Nominativo', 'Etichette'], [['Maria Grazia Rossi', 'VIP, Ceramica']], { Nominativo: 'full_name', Etichette: 'tags' }, [])
    expect(r.valid[0]).toMatchObject({ row: 2, contact: { firstName: 'Maria', lastName: 'Grazia Rossi' }, tags: ['VIP', 'Ceramica'] })
  })

  test('a row with nothing useful is an error', () => {
    const r = analyzeRows('contact', ['Note'], [['solo una nota']], { Note: 'notes' }, [])
    expect(r.errors[0].row).toBe(2)
  })
})

describe('partita IVA delle aziende (tappa 10)', () => {
  const map = { 'Ragione sociale': 'name', 'P.IVA': 'vat_number' } as const
  test('una riga senza P.IVA o con una P.IVA sbagliata va negli errori', () => {
    const a = analyzeRows('company', ['Ragione sociale', 'P.IVA'], [['Rossi srl', ''], ['Bianchi spa', '01234567890'], ['Verdi snc', 'IT 0123 4567 897'], ['Müller GmbH', 'DE123456789']], map, [])
    expect(a.errors.map(e => [e.row, e.messages[0]])).toEqual([
      [2, 'Scrivi la partita IVA'],
      [3, 'Questa partita IVA non è valida: controlla le cifre'],
    ])
    expect(a.valid.map(v => (v.kind === 'company' ? [v.company.vatNumber, v.company.vatCountry] : null))).toEqual([
      ['01234567897', 'IT'],
      ['123456789', 'DE'],
    ])
  })
})
