import { describe, expect, test } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import { compileFilter, FilterError } from './compile'
import type { FilterGroup } from './types'
import type { CustomFieldDef } from '@/features/custom-fields/validate'

const dialect = new PgDialect()
const ACCOUNT = '00000000-0000-0000-0000-000000000001'
const defs: CustomFieldDef[] = [
  { key: 'canale', label: 'Canale', type: 'select', options: ['Banco', 'Sito'] },
  { key: 'coperti', label: 'Coperti', type: 'number', options: [] },
]

function compile(def: FilterGroup, objectType: 'contact' | 'company' = 'contact') {
  return dialect.sqlToQuery(compileFilter(def, { objectType, accountId: ACCOUNT, defs }))
}

const one = (field: string, op: string, value?: unknown): FilterGroup => ({ match: 'all', conditions: [{ field, op, value } as never] })

describe('compileFilter', () => {
  test('unknown field throws FilterError', () => expect(() => compile(one('colore', 'eq', 'rosso'))).toThrow(FilterError))

  test('field name never interpolated: "first_name; drop table" throws', () =>
    expect(() => compile(one('first_name; drop table contacts', 'eq', 'x'))).toThrow(FilterError))

  test('values are parameters, not SQL text', () => {
    const q = compile(one('first_name', 'eq', "Mario'); drop table contacts; --"))
    expect(q.sql).not.toContain('drop table')
    expect(q.params).toContain("Mario'); drop table contacts; --")
  })

  test('contains escapes % and _', () => {
    const q = compile(one('first_name', 'contains', '50%'))
    expect(q.params).toContain('%50\\%%')
  })

  test('custom select field uses jsonb text extraction', () => {
    const q = compile(one('custom.canale', 'eq', 'Sito'))
    expect(q.sql).toMatch(/custom.*->>/)
    expect(q.params).toEqual(expect.arrayContaining(['canale', 'Sito']))
  })

  test('select value outside the options throws', () => expect(() => compile(one('custom.canale', 'eq', 'Fax'))).toThrow(FilterError))

  test('gt on text field throws', () => expect(() => compile(one('first_name', 'gt', 'M'))).toThrow(FilterError))

  test('number field accepts gt with a number', () => {
    const q = compile(one('custom.coperti', 'gt', 10))
    expect(q.params).toContain(10)
  })

  test('date accepts italian format', () => {
    const q = compile(one('birth_date', 'lt', '01/01/1990'))
    expect(q.params).toContain('1990-01-01')
  })

  test('between needs two values', () => expect(() => compile(one('birth_date', 'between', ['1990-01-01']))).toThrow(FilterError))

  test('nesting deeper than 3 throws', () => {
    const deep: FilterGroup = {
      match: 'all',
      conditions: [{ match: 'any', conditions: [{ match: 'all', conditions: [{ match: 'any', conditions: [] }] }] }],
    }
    expect(() => compile(deep)).toThrow(FilterError)
  })

  test('any group joins with or', () => {
    const q = compile({
      match: 'any',
      conditions: [
        { field: 'address.city', op: 'eq', value: 'Milano' },
        { field: 'address.city', op: 'eq', value: 'Roma' },
      ],
    })
    expect(q.sql).toContain(' or ')
  })

  test('company fields are checked against the company catalog', () => {
    expect(() => compile(one('first_name', 'eq', 'x'), 'company')).toThrow(FilterError)
    expect(() => compile(one('vat_number', 'eq', 'IT123'), 'company')).not.toThrow()
  })

  test('empty group matches everything', () => expect(compile({ match: 'all', conditions: [] }).sql).toBe('true'))
})
