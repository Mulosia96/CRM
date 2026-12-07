import { describe, expect, test } from 'vitest'
import { countElements, headline, overpassQuery, sampleSites, websiteOf, type OsmElement } from './market'

const el = (id: number, tags: Record<string, string>): OsmElement => ({ type: 'node', id, tags })

describe('studio di mercato (tappa 17)', () => {
  test('the query asks for named places of the sector in the area, with tags only', () => {
    const q = overpassQuery({ sector: 'ristorante', area: 'Vasto', level: 'comune' })
    expect(q).toContain('["admin_level"="8"]["name"="Vasto"]')
    expect(q).toContain('nwr["amenity"="restaurant"]["name"](area.zona);')
    expect(q).toContain('out tags;')
  })

  test('quotes in the name of the area cannot break the query; a wrong filter is refused', () => {
    expect(overpassQuery({ sector: 'bar', area: 'A"];out;', level: 'comune' })).toContain('"name"="A\\"];out;"')
    expect(() => overpassQuery({ sector: 'tag', osmTag: 'shop=x"]', area: 'Vasto', level: 'comune' })).toThrow()
    expect(overpassQuery({ sector: 'tag', osmTag: 'shop=bakery', area: 'Chieti', level: 'provincia' })).toContain('nwr["shop"="bakery"]')
  })

  test('a Facebook page given as website counts as social, not as a site', () => {
    expect(websiteOf({ website: 'www.ristorante.it' })).toBe('https://www.ristorante.it')
    expect(websiteOf({ website: 'https://facebook.com/ristorante' })).toBeNull()
    expect(websiteOf({ 'contact:website': 'http://a.it;http://b.it' })).toBe('http://a.it')
  })

  test('counts: with site, only social, nothing; the same place twice is counted once', () => {
    const c = countElements([
      el(1, { name: 'Da Mario', website: 'damario.it' }),
      { type: 'way', id: 2, tags: { name: 'Da  Mario', website: 'damario.it' } },
      el(3, { name: 'Il Faro', 'contact:instagram': 'ilfaro' }),
      el(4, { name: 'Lo Scoglio', website: 'https://www.facebook.com/scoglio' }),
      el(5, { name: 'Senza niente' }),
      el(6, {}),
    ])
    expect(c).toEqual({ total: 4, withSite: 1, socialOnly: 2, nothing: 1 })
    expect(headline(c, 'ristoranti', 'Vasto')).toBe('Su 4 ristoranti a Vasto, 3 non hanno un sito (75%)')
  })

  test('the sample takes different sites, at most n', () => {
    const list = Array.from({ length: 30 }, (_, i) => el(i, { name: `N${i}`, website: `s${i % 20}.it` }))
    const s = sampleSites(list, 15, () => 0.5)
    expect(s).toHaveLength(15)
    expect(new Set(s).size).toBe(15)
  })
})
