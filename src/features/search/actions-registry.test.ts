import { describe, expect, test } from 'vitest'
import { grantFor } from '@/features/members/permissions'
import { matchActions, type AppAction } from './actions-registry'

const allOn = { loyalty: true, orders: true, sales: true, campaigns: true, events: true }

describe('matchActions', () => {
  test('"esporta" finds export actions for owner', () => {
    const labels = matchActions('esporta', allOn, grantFor('titolare')).map(a => a.label)
    expect(labels).toContain('Esporta contatti')
    expect(labels).toContain('Esporta aziende')
  })

  test('export actions hidden for collaborator', () =>
    expect(matchActions('esporta', allOn, grantFor('collaboratore')).filter(a => a.permission?.[1] === 'export')).toEqual([]))

  test('accent-insensitive: "attivita" matches "Registro delle attività"', () =>
    expect(matchActions('attivita', allOn, grantFor('titolare')).map(a => a.label)).toContain('Registro delle attività'))

  test('keywords match too: "nuovo cliente" finds "Nuovo contatto"', () =>
    expect(matchActions('nuovo cliente', allOn, grantFor('titolare')).map(a => a.label)).toContain('Nuovo contatto'))

  test('actions of disabled modules hidden', () => {
    const custom: AppAction[] = [{ id: 'x', label: 'Nuova campagna', keywords: [], href: '/campagne/nuova', module: 'campaigns' }]
    expect(matchActions('campagna', { ...allOn, campaigns: false }, grantFor('titolare'), custom)).toEqual([])
    expect(matchActions('campagna', allOn, grantFor('titolare'), custom)).toHaveLength(1)
  })

  test('at most 5 results', () => expect(matchActions('e', allOn, grantFor('titolare')).length).toBeLessThanOrEqual(5))
})
