import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { cleanGuide, searchSections, splitSections } from './search'
import { GUIDE_PAGES } from './sections'

const all = GUIDE_PAGES.flatMap(p => splitSections(p.slug, p.title, cleanGuide(readFileSync(path.join('docs', p.file), 'utf8'))))

describe('guide search', () => {
  it('every page file exists and has sections', () => {
    for (const p of GUIDE_PAGES) expect(all.some(s => s.slug === p.slug)).toBe(true)
  })

  it('drops the note for us at the top', () => {
    expect(cleanGuide('# T\n\nGuida per chi usa il CRM. È anche la base.\n\nTesto')).not.toContain('Guida per chi usa')
  })

  it('sections carry the heading id of the page', () => {
    const s = splitSections('x', 'X', '# X\n\nintro\n\n## Primo passo\n\ntesto uno\n\n### Più sotto\n\ntesto due')
    expect(s.map(x => x.id)).toEqual(['', 'primo-passo', 'piu-sotto'])
    expect(s[1].text).toBe('testo uno')
  })

  it('"come esporto i contatti" leads to the export guide', () => {
    const hits = searchSections(all, 'come esporto i contatti')
    expect(hits[0]?.slug).toBe('import-export')
  })

  it('finds the plan limits and the read-only mode', () => {
    expect(searchSections(all, 'sola lettura')[0]?.slug).toBe('abbonamento')
    expect(searchSections(all, 'punti premio').some(h => h.slug === 'fedelta')).toBe(true)
  })

  it('no meaningful word, no results', () => {
    expect(searchSections(all, 'come di')).toEqual([])
  })
})
