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

describe('actions of tappa 3', () => {
  const labels = (q: string, preset: Parameters<typeof grantFor>[0], modules = allOn) => matchActions(q, modules, grantFor(preset)).map(a => a.label)

  test('"cassa" finds "Apri la cassa" for the cash desk role, not for marketing', () => {
    expect(labels('cassa', 'cassa')).toContain('Apri la cassa')
    expect(labels('cassa', 'marketing')).not.toContain('Apri la cassa')
  })

  test('"Apri la cassa" needs the loyalty part switched on', () =>
    expect(labels('cassa', 'cassa', { ...allOn, loyalty: false })).not.toContain('Apri la cassa'))

  test('roles and users only for the Titolare', () => {
    expect(matchActions('ruoli', allOn, grantFor('responsabile'))).toEqual([])
    expect(labels('ruoli', 'titolare')).toContain('Ruoli e permessi')
    expect(labels('utenti', 'responsabile')).toEqual([])
  })

  test('new order, loyalty rules, sites and forms', () => {
    expect(labels('nuovo ordine', 'cassa')).toContain('Nuovo ordine')
    expect(labels('nuovo ordine', 'marketing')).toEqual([])
    expect(labels('regole', 'titolare')).toContain('Regole della fedeltà')
    expect(labels('siti', 'titolare')).toContain('Siti collegati')
    expect(labels('moduli sito', 'titolare')).toContain('Moduli')
    expect(labels('landing', 'titolare')).toEqual(expect.arrayContaining(['Nuova landing page', 'Landing page']))
    expect(labels('siti', 'cassa')).not.toContain('Siti collegati')
  })

  test('"tema" offers dark and light, which change the theme instead of opening a page', () => {
    const found = matchActions('tema', allOn, grantFor('sola_lettura'))
    expect(found.map(a => [a.label, a.theme])).toEqual(
      expect.arrayContaining([
        ['Tema scuro', 'dark'],
        ['Tema chiaro', 'light'],
      ]),
    )
  })

  test('actions that open a page the role cannot use are hidden', () => {
    expect(labels('nuovo contatto', 'sola_lettura')).toEqual([])
    expect(labels('etichette', 'cassa')).toEqual([])
  })
})

describe('actions of tappa 4', () => {
  const labels = (q: string, preset: Parameters<typeof grantFor>[0], modules = allOn) => matchActions(q, modules, grantFor(preset)).map(a => a.label)

  test('"campagna" finds "Nuova campagna" for marketing, not for the till', () => {
    expect(labels('campagna', 'marketing')).toContain('Nuova campagna')
    expect(labels('campagna', 'cassa')).not.toContain('Nuova campagna')
  })

  test('mailing list, event and email style', () => {
    expect(labels('mailing', 'marketing')).toContain('Nuova mailing list')
    expect(labels('fiera', 'marketing')).toContain('Nuovo evento')
    expect(labels('fiera', 'marketing', { ...allOn, events: false })).not.toContain('Nuovo evento')
    expect(labels('logo email', 'titolare')).toContain('Stile delle email')
  })

  test('le azioni dell’assistente solo quando l’assistente si vede', () => {
    expect(matchActions('biglietto', allOn, grantFor('titolare')).map(a => a.id)).not.toContain('ai-card')
    expect(matchActions('biglietto', allOn, grantFor('titolare'), undefined, true).map(a => a.id)).toContain('ai-card')
    expect(matchActions('biglietto', allOn, grantFor('sola_lettura'), undefined, true).map(a => a.id)).not.toContain('ai-card')
  })
})
