import { describe, expect, test } from 'vitest'
import { ACTIONS, ALLOWED, AREAS, can, cleanPermissions, grantFor, PRESETS, type PresetKey } from './permissions'

describe('catalogue', () => {
  test('areas and actions are those of the plan, in order', () => {
    expect(AREAS).toEqual([
      'contacts',
      'segments',
      'orders',
      'sales',
      'products',
      'tasks',
      'loyalty_desk',
      'loyalty_rules',
      'campaigns',
      'lists',
      'automations',
      'reports',
      'sites',
      'seo',
      'social',
      'settings',
    ])
    expect(ACTIONS).toEqual(['view', 'edit', 'delete', 'export', 'send'])
  })

  test('every preset uses only allowed actions', () => {
    for (const [key, preset] of Object.entries(PRESETS)) {
      for (const [area, actions] of Object.entries(preset.permissions)) {
        for (const a of actions!) expect(ALLOWED[area as keyof typeof ALLOWED], `${key}.${area}.${a}`).toContain(a)
      }
    }
  })

  test('collaboratore: what collaborators could do before, plus deals and quotes (tappa 7), products and activities (tappa 10)', () =>
    expect(PRESETS.collaboratore.permissions).toEqual({
      contacts: ['view', 'edit'],
      segments: ['view', 'edit', 'delete'],
      orders: ['view', 'edit'],
      sales: ['view', 'edit', 'send'],
      products: ['view', 'edit'],
      tasks: ['view', 'edit'],
      loyalty_desk: ['view', 'edit'],
      loyalty_rules: ['view'],
      campaigns: ['view', 'edit', 'delete', 'send'],
      lists: ['view', 'edit', 'delete'],
      automations: ['view', 'edit'],
      reports: ['view'],
      sites: ['view'],
      seo: ['view'],
      social: ['view', 'edit'],
      settings: ['view'],
    }))

  test('responsabile can do every allowed action', () => expect(PRESETS.responsabile.permissions).toEqual(ALLOWED))

  test('sola lettura only views, everywhere', () => expect(Object.values(PRESETS.sola_lettura.permissions).every(a => a!.join() === 'view')).toBe(true))
})

describe('can', () => {
  test.each<[PresetKey, Parameters<typeof can>[1], Parameters<typeof can>[2], boolean]>([
    ['cassa', 'orders', 'edit', true],
    ['cassa', 'reports', 'view', false],
    ['cassa', 'loyalty_desk', 'edit', true],
    ['marketing', 'orders', 'view', false],
    ['marketing', 'contacts', 'export', true],
    ['titolare', 'automations', 'send', true],
    ['sola_lettura', 'contacts', 'edit', false],
  ])('%s %s.%s → %s', (preset, area, action, expected) => expect(can(grantFor(preset), area, action)).toBe(expected))

  test('the owner flag comes only with titolare', () => {
    expect(grantFor('titolare').owner).toBe(true)
    expect(grantFor('responsabile').owner).toBe(false)
  })
})

describe('cleanPermissions', () => {
  test('keeps only allowed actions and adds view', () =>
    expect(cleanPermissions({ orders: ['delete', 'edit'], bogus: ['view'] })).toEqual({ orders: ['view', 'edit'] }))
  test('drops areas left empty and junk values', () => expect(cleanPermissions({ contacts: [], sites: 'edit', reports: ['nope'] })).toEqual({}))
  test('not an object → nothing', () => expect(cleanPermissions('x')).toEqual({}))
})
