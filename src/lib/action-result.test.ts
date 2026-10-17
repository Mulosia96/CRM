import { expect, test } from 'vitest'
import { fail, ok } from './action-result'

test('ok wraps data', () => expect(ok(5)).toEqual({ ok: true, data: 5 }))

test('fail carries italian message and code', () =>
  expect(fail('Non hai i permessi', 'forbidden')).toEqual({ ok: false, error: 'Non hai i permessi', code: 'forbidden' }))

test('fail can carry extra data', () =>
  expect(fail('Doppione', 'conflict', [1])).toEqual({ ok: false, error: 'Doppione', code: 'conflict', data: [1] }))
