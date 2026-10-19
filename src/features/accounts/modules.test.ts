import { describe, expect, test } from 'vitest'
import { modulesFromOnboarding, navItems } from './modules'

describe('modulesFromOnboarding', () => {
  test('pizzeria: people + loyalty', () =>
    expect(modulesFromOnboarding({ businessName: 'Scrok', businessType: 'pizzeria', sellsTo: 'people', wantsLoyalty: true })).toEqual({
      loyalty: true,
      orders: true,
      sales: false,
      campaigns: true,
      events: true,
    }))

  test('plumber: companies, no loyalty', () =>
    expect(
      modulesFromOnboarding({ businessName: 'Idraulica Rossi', businessType: 'idraulico', sellsTo: 'companies', wantsLoyalty: false }),
    ).toEqual({ loyalty: false, orders: false, sales: true, campaigns: true, events: true }))

  test('both: sales and orders on', () =>
    expect(modulesFromOnboarding({ businessName: 'X', businessType: 'tipografia', sellsTo: 'both', wantsLoyalty: false })).toMatchObject({
      sales: true,
      orders: true,
    }))
})

describe('navItems', () => {
  const allOff = { loyalty: false, orders: false, sales: false, campaigns: false, events: false }
  const allOn = { loyalty: true, orders: true, sales: true, campaigns: true, events: true }

  test('navItems always has home, contacts, companies, segments', () =>
    expect(navItems(allOff).map(i => i.key)).toEqual(['home', 'contacts', 'companies', 'segments']))

  test('navItems shows built modules when enabled, hides the ones not yet built', () =>
    expect(navItems(allOn).map(i => i.key)).toEqual(['home', 'contacts', 'companies', 'orders', 'loyalty', 'segments']))
})
