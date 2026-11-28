import { describe, expect, test } from 'vitest'
import { grantFor } from '@/features/members/permissions'
import { validateSpec } from './spec'
import { DASHBOARD_TEMPLATES, templateTiles } from './templates'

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
