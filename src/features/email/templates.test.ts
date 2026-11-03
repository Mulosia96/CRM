import { describe, expect, test } from 'vitest'
import { emailSchema } from './blocks'
import { OCCASIONS, READY_TEMPLATES, TEMPLATE_KINDS, templateKindFor, templatesFor } from './templates'

describe('ready-made templates', () => {
  test('6 occasions for each of the 4 kinds of business', () => {
    expect(READY_TEMPLATES).toHaveLength(24)
    for (const kind of TEMPLATE_KINDS)
      for (const occasion of OCCASIONS) expect(READY_TEMPLATES.find(t => t.kind === kind && t.occasion === occasion)).toBeDefined()
  })

  test.each(READY_TEMPLATES.map(t => [t.key, t] as const))('%s is a valid email with a footer and a button to the site', (_key, t) => {
    expect(emailSchema.safeParse(t.content).success).toBe(true)
    expect(t.content.blocks.some(b => b.type === 'footer')).toBe(true)
    expect(t.content.blocks.some(b => b.type === 'button' && b.href === '{{sito}}')).toBe(true)
  })

  test('the reward template uses the automatic fields of the loyalty', () => {
    const premio = READY_TEMPLATES.find(t => t.kind === 'ristorazione' && t.occasion === 'premio')!
    expect(JSON.stringify(premio.content)).toMatch(/\{\{premio/)
  })
})

describe('which family of templates fits a business', () => {
  test.each([
    ['pizzeria', 'people', 'ristorazione'],
    ['Bar Centrale', 'people', 'ristorazione'],
    ['Studio dentistico', 'people', 'studio'],
    ['parrucchiere', 'people', 'studio'],
    ['idraulico', 'companies', 'b2b'],
    ['tipografia', 'both', 'negozio'],
    ['', null, 'negozio'],
  ] as const)('%s (%s) → %s', (type, sellsTo, kind) => expect(templateKindFor(type, sellsTo)).toBe(kind))

  test('the templates of the business come first, then the others', () => {
    const list = templatesFor('pizzeria', 'people')
    expect(list).toHaveLength(24)
    expect(list.slice(0, 6).every(t => t.kind === 'ristorazione')).toBe(true)
  })
})
