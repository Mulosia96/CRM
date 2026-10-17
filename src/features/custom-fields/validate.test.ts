import { describe, expect, test } from 'vitest'
import { fieldKeyFromLabel, validateCustomValues, type CustomFieldDef } from './validate'

const canale: CustomFieldDef = { key: 'canale', label: 'Canale', type: 'select', options: ['Banco', 'Sito'] }
const visita: CustomFieldDef = { key: 'ultima_visita', label: 'Ultima visita', type: 'date', options: [] }
const coperti: CustomFieldDef = { key: 'coperti', label: 'Coperti', type: 'number', options: [] }
const vip: CustomFieldDef = { key: 'vip', label: 'VIP', type: 'boolean', options: [] }

describe('validateCustomValues', () => {
  test('select value must be one of options', () => expect(validateCustomValues([canale], { canale: 'Fax' }).ok).toBe(false))

  test('italian date converted', () =>
    expect(validateCustomValues([visita], { ultima_visita: '01/10/2026' })).toEqual({ ok: true, values: { ultima_visita: '2026-10-01' } }))

  test('unknown key rejected', () => {
    const r = validateCustomValues([canale], { colore: 'rosso' })
    expect(r).toEqual({ ok: false, errors: { colore: 'Campo sconosciuto' } })
  })

  test('empty string becomes null', () => expect(validateCustomValues([canale], { canale: '' })).toEqual({ ok: true, values: { canale: null } }))

  test('number accepts italian decimal comma', () =>
    expect(validateCustomValues([coperti], { coperti: '12,5' })).toEqual({ ok: true, values: { coperti: 12.5 } }))

  test('number rejects text', () => expect(validateCustomValues([coperti], { coperti: 'tanti' }).ok).toBe(false))

  test('boolean accepts true/false and sì/no', () => {
    expect(validateCustomValues([vip], { vip: true })).toEqual({ ok: true, values: { vip: true } })
    expect(validateCustomValues([vip], { vip: 'sì' })).toEqual({ ok: true, values: { vip: true } })
    expect(validateCustomValues([vip], { vip: 'no' })).toEqual({ ok: true, values: { vip: false } })
  })
})

describe('fieldKeyFromLabel', () => {
  test('lowercase, underscores, no accents', () => expect(fieldKeyFromLabel('Città di nascita')).toBe('citta_di_nascita'))
  test('strips symbols', () => expect(fieldKeyFromLabel(' N° tessera! ')).toBe('n_tessera'))
})
