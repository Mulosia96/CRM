import { describe, expect, test } from 'vitest'
import { applyMerge } from './merge'

describe('applyMerge', () => {
  test('fills the fields of the person', () =>
    expect(applyMerge('Ciao {{nome}}, hai {{punti}} punti', { nome: 'Mario', punti: 120, attivita: 'X' })).toBe('Ciao Mario, hai 120 punti'))

  test('an empty field without fallback also removes the space before it', () => expect(applyMerge('Ciao {{nome}},', { attivita: 'X' })).toBe('Ciao,'))

  test('the fallback is used when the field is empty', () => expect(applyMerge('Ciao {{nome|cliente}}', { attivita: 'X' })).toBe('Ciao cliente'))

  test('an unknown field is left as written', () => expect(applyMerge('{{sconosciuto}}', { attivita: 'X' })).toBe('{{sconosciuto}}'))

  test('the business name and the site', () =>
    expect(applyMerge('{{attivita}} – {{sito}}', { attivita: 'Pizzeria', sito: 'https://esempio.it' })).toBe('Pizzeria – https://esempio.it'))

  test('zero points is a value, not an empty field', () => expect(applyMerge('Hai {{punti}} punti', { attivita: 'X', punti: 0 })).toBe('Hai 0 punti'))
})
