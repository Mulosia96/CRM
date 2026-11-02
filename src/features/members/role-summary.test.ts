import { describe, expect, test } from 'vitest'
import { PRESETS } from './permissions'
import { roleSummary } from './role-summary'

describe('roleSummary', () => {
  test('a role that can do an action everywhere says "tutto"', () =>
    expect(roleSummary(PRESETS.responsabile.permissions)).toBe('Questo ruolo vede, modifica, cancella, esporta e invia o accende: tutto.'))

  test('read only', () => expect(roleSummary(PRESETS.sola_lettura.permissions)).toBe('Questo ruolo vede: tutto.'))

  test('only some parts are listed by name', () => expect(roleSummary({ orders: ['view', 'edit'] })).toBe('Questo ruolo vede: ordini; modifica: ordini.'))

  test('mixed: everything for one action, some parts for another', () =>
    expect(roleSummary({ ...PRESETS.sola_lettura.permissions, orders: ['view', 'edit'] })).toBe('Questo ruolo vede: tutto; modifica: ordini.'))

  test('nothing ticked', () => expect(roleSummary({})).toBe('Questo ruolo non può fare niente: spunta almeno una casella.'))
})
