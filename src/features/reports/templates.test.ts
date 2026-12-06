import { describe, expect, test } from 'vitest'
import { grantFor } from '@/features/members/permissions'
import { validateSpec } from './spec'
import { askedFocus, DASHBOARD_TEMPLATES, focusTiles, templateTiles } from './templates'

const allOn = { loyalty: true, orders: true, sales: true, campaigns: true, events: true }

describe('ready-made dashboards', () => {
  test.each(DASHBOARD_TEMPLATES.flatMap(t => t.tiles.map(tile => [`${t.name}: ${tile.name}`, tile] as const)))('%s is a valid report', (_, tile) => {
    const r = validateSpec(tile.spec, { role: grantFor('titolare'), modules: allOn })
    expect(r.ok ? 'ok' : r.error).toBe('ok')
  })

  test('with everything on, the owner gets every tile', () => {
    for (const t of DASHBOARD_TEMPLATES) expect(templateTiles(t, { role: grantFor('titolare'), modules: allOn })).toHaveLength(t.tiles.length)
  })

  test('a part that is off takes its tiles away; with nothing left the template is not offered', () => {
    const modules = { ...allOn, orders: false, campaigns: false }
    const owner = grantFor('titolare')
    const sales = templateTiles(DASHBOARD_TEMPLATES.find(t => t.key === 'vendite')!, { role: owner, modules })
    expect(sales).toHaveLength(0)
    const customers = templateTiles(DASHBOARD_TEMPLATES.find(t => t.key === 'clienti')!, { role: owner, modules }).map(t => t.name)
    expect(customers).not.toContain('Clienti per fascia di speso')
    expect(customers).toContain('Clienti per origine')
    const loyalty = templateTiles(DASHBOARD_TEMPLATES.find(t => t.key === 'fedelta')!, { role: owner, modules: { ...allOn, loyalty: false } })
    expect(loyalty).toHaveLength(0)
  })

  test('the role decides too: the cash desk has no reports about emails', () => {
    const tiles = templateTiles(DASHBOARD_TEMPLATES.find(t => t.key === 'campagne')!, { role: grantFor('cassa'), modules: allOn })
    expect(tiles).toHaveLength(0)
  })
})

describe('Report pronti (tappa 12)', () => {
  const owner = grantFor('titolare')
  test('every template has a group, and the thirteen are all there', () => {
    expect(DASHBOARD_TEMPLATES).toHaveLength(13)
    for (const t of DASHBOARD_TEMPLATES) expect(['vendite', 'clienti', 'email', 'eventi', 'team']).toContain(t.group)
  })
  test('"Vedi i numeri" of an event keeps only the tiles about events, each for that event', () => {
    const t = DASHBOARD_TEMPLATES.find(x => x.key === 'eventi')!
    const tiles = focusTiles(templateTiles(t, { role: owner, modules: allOn }), t, 'evento', ' Fiera ')!
    expect(tiles.length).toBe(t.tiles.length)
    for (const tile of tiles) expect(tile.spec.only).toEqual({ field: 'event', values: ['Fiera'] })
    for (const tile of tiles) expect(validateSpec(tile.spec, { role: owner, modules: allOn }).ok).toBe(true)
  })
  test('a form in "Liste e moduli" keeps only the tiles about forms; an unknown focus is refused', () => {
    const t = DASHBOARD_TEMPLATES.find(x => x.key === 'liste')!
    const tiles = focusTiles(t.tiles, t, 'modulo', 'Contatti')!
    expect(tiles.map(x => x.spec.source)).toEqual(['forms', 'forms'])
    expect(focusTiles(t.tiles, t, 'constructor', 'x')).toBeNull()
    expect(focusTiles(t.tiles, t, 'evento', 'x')).toBeNull()
    expect(askedFocus(t, { lista: 'Newsletter', modulo: 'x' })).toEqual({ param: 'lista', label: 'lista', value: 'Newsletter' })
    expect(askedFocus(t, { lista: 'x'.repeat(201) })).toBeNull()
  })
})
