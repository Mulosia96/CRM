import { describe, expect, test } from 'vitest'
import { matchActions, type AppAction } from './actions-registry'

const allOn = { loyalty: true, orders: true, sales: true, campaigns: true, events: true }

describe('matchActions', () => {
  test('"esporta" finds export actions for owner', () => {
    const labels = matchActions('esporta', allOn, 'owner').map(a => a.label)
    expect(labels).toContain('Esporta contatti')
    expect(labels).toContain('Esporta aziende')
  })

  test('export actions hidden for collaborator', () =>
    expect(matchActions('esporta', allOn, 'collaborator').filter(a => a.permission === 'export')).toEqual([]))

  test('accent-insensitive: "attivita" matches "Registro delle attività"', () =>
    expect(matchActions('attivita', allOn, 'owner').map(a => a.label)).toContain('Registro delle attività'))

  test('keywords match too: "nuovo cliente" finds "Nuovo contatto"', () =>
    expect(matchActions('nuovo cliente', allOn, 'owner').map(a => a.label)).toContain('Nuovo contatto'))

  test('actions of disabled modules hidden', () => {
    const custom: AppAction[] = [{ id: 'x', label: 'Nuova campagna', keywords: [], href: '/campagne/nuova', module: 'campaigns' }]
    expect(matchActions('campagna', { ...allOn, campaigns: false }, 'owner', custom)).toEqual([])
    expect(matchActions('campagna', allOn, 'owner', custom)).toHaveLength(1)
  })

  test('at most 5 results', () => expect(matchActions('e', allOn, 'owner').length).toBeLessThanOrEqual(5))
})
