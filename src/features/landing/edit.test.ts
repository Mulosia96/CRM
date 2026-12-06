import { describe, expect, test } from 'vitest'
import { blankContent, formsOf, landingContentSchema, slugify, videoOf, type LandingContent } from './blocks'
import { addBlock, findBlock, moveBlockTo, moveSection, newPageBlock, newSection, nudgeBlock, removeBlock, setColumns } from './edit'

const page = (): LandingContent => {
  const c = blankContent('Promo')
  c.sections.push({ ...newSection(2), id: 's2' })
  c.sections[1].columns[0].push({ id: 'x', type: 'divider' })
  c.sections[1].columns[1].push({ id: 'f', type: 'form', formId: '11111111-1111-4111-8111-111111111111', button: 'Invia' })
  return c
}

describe('the blocks and sections of a page', () => {
  test('a blank page and a filled one pass the schema; a wrong link does not', () => {
    expect(landingContentSchema.safeParse(blankContent('Ciao')).success).toBe(true)
    expect(landingContentSchema.safeParse(page()).success).toBe(true)
    const bad = page()
    bad.sections[0].columns[0].push({ id: 'b', type: 'button', label: 'Vai', href: 'javascript:alert(1)', align: 'left' })
    expect(landingContentSchema.safeParse(bad).success).toBe(false)
    const four = page()
    four.sections[1].columns.push([], [])
    expect(landingContentSchema.safeParse(four).success).toBe(false)
  })

  test('the name in the link', () => {
    expect(slugify('Promo di Natale!')).toBe('promo-di-natale')
    expect(slugify('Caffè & Co.')).toBe('caffe-co')
    expect(slugify('***')).toBe('pagina')
    expect(slugify('a'.repeat(80)).length).toBe(60)
  })

  test('YouTube and Vimeo links; anything else is not a video', () => {
    expect(videoOf('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({ provider: 'youtube', id: 'dQw4w9WgXcQ' })
    expect(videoOf('https://youtu.be/dQw4w9WgXcQ')).toEqual({ provider: 'youtube', id: 'dQw4w9WgXcQ' })
    expect(videoOf('https://vimeo.com/123456789')).toEqual({ provider: 'vimeo', id: '123456789' })
    expect(videoOf('https://example.com/video')).toBeNull()
  })

  test('the forms a page shows', () => {
    expect(formsOf(page())).toEqual(['11111111-1111-4111-8111-111111111111'])
  })
})

describe('moving blocks', () => {
  test('drag to another section and column', () => {
    const c = moveBlockTo(page(), 'b1', { section: 1, column: 1, index: 0 })
    expect(findBlock(c, 'b1')).toEqual({ section: 1, column: 1, index: 0 })
    expect(c.sections[0].columns[0].map(b => b.id)).toEqual(['b2'])
  })

  test('"Sposta su/giù" inside a column, then across columns and sections', () => {
    let c = page()
    c = nudgeBlock(c, 'b2', -1)
    expect(c.sections[0].columns[0].map(b => b.id)).toEqual(['b2', 'b1'])
    c = nudgeBlock(c, 'b1', 1)
    expect(findBlock(c, 'b1')).toEqual({ section: 1, column: 0, index: 0 })
    c = nudgeBlock(c, 'x', 1)
    expect(findBlock(c, 'x')).toEqual({ section: 1, column: 1, index: 0 })
    // The last block of the page goes nowhere.
    expect(nudgeBlock(c, 'f', 1)).toBe(c)
  })

  test('fewer columns keep every block; sections move; blocks are added and removed', () => {
    let c = setColumns(page(), 1, 1)
    expect(c.sections[1].columns.map(col => col.map(b => b.id))).toEqual([['x', 'f']])
    c = setColumns(c, 1, 3)
    expect(c.sections[1].columns).toHaveLength(3)
    c = moveSection(c, 1, 0)
    expect(c.sections[0].id).toBe('s2')
    c = addBlock(c, { section: 0, column: 2 }, newPageBlock('countdown'))
    expect(c.sections[0].columns[2][0].type).toBe('countdown')
    expect(landingContentSchema.safeParse(c).success).toBe(true)
    c = removeBlock(c, 'x')
    expect(findBlock(c, 'x')).toBeNull()
  })
})
