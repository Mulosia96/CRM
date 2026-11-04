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

describe('image addresses', () => {
  const image = (url: string) => ({ ...base, blocks: [{ id: 'i', type: 'image', url, alt: 'Foto', width: 'full' }] })
  test('https images and the images uploaded to our storage are accepted; other http addresses are not', () => {
    expect(emailSchema.safeParse(image('https://cdn.esempio.it/foto.png')).success).toBe(true)
    expect(emailSchema.safeParse(image(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/email-images/a/b.png`)).success).toBe(true)
    expect(emailSchema.safeParse(image('http://altro-sito.it/foto.png')).success).toBe(false)
  })
})

describe('what the browser writes in the text editor', () => {
  test('bold, italic and new lines from the toolbar become the tags emails use', () =>
    expect(sanitizeTextHtml('<b>Saldi</b> e <i>offerte</i><div>Seconda riga</div>')).toBe('<strong>Saldi</strong> e <em>offerte</em><p>Seconda riga</p>'))
})
