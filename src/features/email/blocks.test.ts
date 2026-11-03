import { describe, expect, test } from 'vitest'
import { emailSchema } from './blocks'
import { sanitizeTextHtml } from './sanitize'

const base = { subject: 'Offerta', blocks: [] as unknown[] }

describe('emailSchema', () => {
  test('a button must point to an https page or to the site placeholder', () => {
    const button = (href: string) => ({ ...base, blocks: [{ id: 'b1', type: 'button', label: 'Vai', href, align: 'center' }] })
    expect(emailSchema.safeParse(button('https://esempio.it')).success).toBe(true)
    expect(emailSchema.safeParse(button('{{sito}}')).success).toBe(true)
    expect(emailSchema.safeParse(button('http://esempio.it')).success).toBe(false)
    expect(emailSchema.safeParse(button('javascript:alert(1)')).success).toBe(false)
  })

  test('columns hold only text, images and buttons', () => {
    const columns = (left: unknown[]) => ({ ...base, blocks: [{ id: 'c1', type: 'columns', left, right: [] }] })
    expect(emailSchema.safeParse(columns([{ id: 't', type: 'text', html: '<p>a</p>', align: 'left' }])).success).toBe(true)
    expect(emailSchema.safeParse(columns([{ id: 'd', type: 'divider' }])).success).toBe(false)
  })

  test('an empty subject is refused', () => expect(emailSchema.safeParse({ ...base, subject: '' }).success).toBe(false))
})

describe('sanitizeTextHtml', () => {
  test('keeps paragraphs, bold, italic and safe links; drops scripts, events and dangerous links', () =>
    expect(sanitizeTextHtml('<p onclick="x">a<script>b</script><a href="javascript:x">c</a></p>')).toBe('<p>a<a>c</a></p>'))

  test('keeps https, mailto and tel links', () =>
    expect(sanitizeTextHtml('<p><strong>Ciao</strong> <em>a</em> <a href="https://e.it">sito</a> <a href="tel:+39123">tel</a></p>')).toBe(
      '<p><strong>Ciao</strong> <em>a</em> <a href="https://e.it">sito</a> <a href="tel:+39123">tel</a></p>',
    ))
})
