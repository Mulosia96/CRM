import { describe, expect, it } from 'vitest'
import { adviseSendTime } from './best-time'
import { suggestedName } from './kinds'
import { missingBeforeSend, missingByStep, stepFromParam, stepsOf, type DraftFacts } from './steps'
import { outsideWindow, spokenLocal } from './when'

const NOW = new Date('2026-12-06T10:00:00Z') // Sunday, 11:00 in Rome
const ready: DraftFacts = {
  name: 'Promozione di dicembre',
  kind: 'promo',
  eventId: null,
  audience: { lists: ['l1'], segments: [], excludeLists: [], excludeSegments: [] },
  contentChosen: true,
  subject: 'Saldi',
  plannedAt: null,
  issue: false,
  recipients: 12,
}

describe('the 5 steps of a campaign', () => {
  it('a complete draft misses nothing', () => {
    expect(missingBeforeSend(ready, NOW)).toEqual([])
  })

  it('says what each step misses, in the order of the steps', () => {
    const d = { ...ready, name: ' ', kind: 'event' as const, audience: { ...ready.audience, lists: [] }, contentChosen: false, plannedAt: new Date('2026-12-01T09:00:00Z') }
    expect(missingBeforeSend(d, NOW)).toEqual([
      { step: 'what', text: 'Dai un nome alla campagna' },
      { step: 'what', text: 'Scegli l’evento a cui inviti' },
      { step: 'who', text: 'Scegli almeno una lista o un segmento' },
      { step: 'content', text: 'Scegli un modello o la pagina bianca' },
      { step: 'when', text: 'L’orario scelto è già passato' },
    ])
  })

  it('nobody reachable and no subject are missing too', () => {
    const m = missingByStep({ ...ready, recipients: 0, subject: '' }, NOW)
    expect(m.who).toEqual(['Nessuno la riceverebbe: controlla le liste, i segmenti e i consensi'])
    expect(m.content).toEqual(['Scrivi l’oggetto dell’email'])
  })

  it('an issue of a newsletter has only the content and the check', () => {
    expect(stepsOf({ issue: true })).toEqual(['content', 'check'])
    const d = { ...ready, issue: true, name: '', audience: { ...ready.audience, lists: [] }, subject: '' }
    expect(missingBeforeSend(d, NOW)).toEqual([{ step: 'content', text: 'Scrivi l’oggetto dell’email' }])
  })

  it('reads the step from the address, inside the steps of the draft', () => {
    expect(stepFromParam('4', stepsOf({ issue: false }))).toBe('when')
    expect(stepFromParam('9', stepsOf({ issue: false }))).toBe('what')
    expect(stepFromParam(undefined, stepsOf({ issue: true }))).toBe('content')
    expect(stepFromParam('2', stepsOf({ issue: true }))).toBe('content')
    expect(stepFromParam('5', stepsOf({ issue: true }))).toBe('check')
  })

  it('suggests a name from the kind, in Rome time', () => {
    expect(suggestedName('promo', NOW)).toBe('Promozione di dicembre')
    expect(suggestedName('event', NOW, 'Festa di Natale')).toBe('Invito: Festa di Natale')
    expect(suggestedName('other', new Date('2026-12-31T23:30:00Z'))).toBe('Campagna di gennaio')
  })
})

describe('the advised time', () => {
  const window = { from: 8, to: 21 }

  it('with few clicks: Tuesday to Thursday at 10', () => {
    const a = adviseSendTime([{ dow: 5, hour: 18, clicks: 199 }], window, NOW)
    expect(a).toMatchObject({ local: '2026-12-08T10:00', fromClicks: false })
  })

  it('with at least 200 clicks: the busiest day and hour of the business', () => {
    const a = adviseSendTime(
      [
        { dow: 5, hour: 18, clicks: 150 },
        { dow: 1, hour: 9, clicks: 60 },
      ],
      window,
      NOW,
    )
    expect(a).toMatchObject({ local: '2026-12-11T18:00', fromClicks: true, why: 'I tuoi clienti cliccano di più il venerdì verso le 18.' })
  })

  it('only clicks inside the window count, and the default stays inside it', () => {
    expect(adviseSendTime([{ dow: 1, hour: 22, clicks: 900 }], window, NOW).fromClicks).toBe(false)
    expect(adviseSendTime([], { from: 11, to: 20 }, NOW).local).toBe('2026-12-08T11:00')
  })

  it('today counts only if the hour is still ahead', () => {
    const tuesdayEarly = new Date('2026-12-08T07:00:00Z') // 8:00 in Rome
    expect(adviseSendTime([], window, tuesdayEarly).local).toBe('2026-12-08T10:00')
    const tuesdayLate = new Date('2026-12-08T09:50:00Z') // 10:50 in Rome
    expect(adviseSendTime([], window, tuesdayLate).local).toBe('2026-12-09T10:00')
  })
})

describe('the chosen time', () => {
  it('reads in words and knows the window', () => {
    expect(spokenLocal('2026-12-08T10:00')).toBe('martedì 8 dicembre alle 10:00')
    expect(outsideWindow('2026-12-08T21:00', { from: 8, to: 21 })).toBe(true)
    expect(outsideWindow('2026-12-08T08:00', { from: 8, to: 21 })).toBe(false)
  })
})
