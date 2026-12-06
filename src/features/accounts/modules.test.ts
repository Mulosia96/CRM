import { grantFor } from '@/features/members/permissions'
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
      contracts: false,
    }))

  test('plumber: companies, no loyalty', () =>
    expect(modulesFromOnboarding({ businessName: 'Idraulica Rossi', businessType: 'idraulico', sellsTo: 'companies', wantsLoyalty: false })).toEqual({
      loyalty: false,
      orders: false,
      sales: true,
      campaigns: true,
      events: true,
      contracts: true,
    }))

  test('both: sales and orders on', () =>
    expect(modulesFromOnboarding({ businessName: 'X', businessType: 'tipografia', sellsTo: 'both', wantsLoyalty: false })).toMatchObject({
      sales: true,
      orders: true,
    }))
})

describe('navItems', () => {
  const allOff = { loyalty: false, orders: false, sales: false, campaigns: false, events: false }
  const allOn = { loyalty: true, orders: true, sales: true, campaigns: true, events: true, contracts: true }

  test('navItems always has home, contacts, companies, tasks, reports, segments, landing pages, SEO', () =>
    expect(navItems(allOff).map(i => i.key)).toEqual(['home', 'contacts', 'companies', 'tasks', 'reports', 'segments', 'landing', 'seo', 'social']))

  test('navItems shows built modules when enabled, hides the ones not yet built', () =>
    expect(navItems(allOn).map(i => i.key)).toEqual([
      'home',
      'contacts',
      'companies',
      'orders',
      'loyalty',
      'deals',
      'reminders',
      'contracts',
      'products',
      'tasks',
      'reports',
      'campaigns',
      'automations',
      'lists',
      'events',
      'segments',
      'landing',
      'seo',
      'social',
    ]))

  test('email, lists and events in the marketing group, for marketing and not for the till', () => {
    const marketing = navItems(allOn, grantFor('marketing')).filter(i => i.group === 'marketing')
    expect(marketing.map(i => i.label)).toEqual(['Email e campagne', 'Automazioni', 'Mailing list', 'Eventi', 'Segmenti', 'Landing page', 'Analisi SEO', 'Social'])
    expect(navItems(allOn, grantFor('cassa')).map(i => i.key)).not.toEqual(expect.arrayContaining(['campaigns']))
    expect(navItems(allOn, grantFor('cassa')).map(i => i.key)).not.toContain('reports')
    expect(
      navItems(allOn, grantFor('cassa'))
        .map(i => i.key)
        .filter(k => ['campaigns', 'automations', 'lists', 'events'].includes(k)),
    ).toEqual([])
  })

  test('automations only with the email part and automations.view', () => {
    expect(navItems({ ...allOn, campaigns: false }).map(i => i.key)).not.toContain('automations')
    expect(navItems(allOn, grantFor('collaboratore')).map(i => i.key)).toContain('automations')
    expect(navItems(allOn, grantFor('sola_lettura')).map(i => i.key)).toContain('automations')
    expect(navItems(allOn, grantFor('cassa')).map(i => i.key)).not.toContain('automations')
  })

  test('events need their own part switched on', () => expect(navItems({ ...allOn, events: false }).map(i => i.key)).not.toContain('events'))
})
