import { describe, expect, test } from 'vitest'
import type { EmailContent } from './blocks'
import { renderEmail } from './render'

const brand = { senderName: 'Pizzeria Da Lucia', logoUrl: 'https://cdn.esempio.it/logo.png', primaryColor: '#c4253f', footerText: 'Via Roma 1, Cagliari' }
const merge = { nome: 'Mario', attivita: 'Pizzeria Da Lucia', sito: 'https://esempio.it' }

const email: EmailContent = {
  subject: 'Offerta di novembre',
  blocks: [
    { id: 'l', type: 'logo' },
    { id: 'h', type: 'heading', text: 'Ciao {{nome}}', align: 'left' },
    { id: 't', type: 'text', html: '<p>Solo per te uno <strong>sconto</strong>.</p>', align: 'left' },
    { id: 'b', type: 'button', label: 'Prenota', href: 'https://esempio.it/prenota', align: 'center' },
  ],
}

describe('renderEmail', () => {
  test('a promotional email: MJML tables, the button, the unsubscribe link and a plain text part', () => {
    const r = renderEmail(email, { brand, merge, promotional: true, unsubscribeUrl: 'https://crm.it/disiscrizione/abc' })
    expect(r.html).toContain('<table')
    expect(r.html).toContain('Prenota')
    expect(r.html).toContain('https://crm.it/disiscrizione/abc')
    expect(r.html).toContain('Ciao Mario')
    expect(r.text).toContain('Solo per te uno sconto.')
    expect(r.text).not.toContain('<')
    expect(r.text).toContain('https://crm.it/disiscrizione/abc')
  })

  test('with link tracking the original link is replaced, and listed in links', () => {
    const r = renderEmail(email, { brand, merge, promotional: true, unsubscribeUrl: 'https://crm.it/u', trackLink: (_u, i) => `https://crm.it/e/c/tok${i}` })
    expect(r.links[0]).toBe('https://esempio.it/prenota')
    expect(r.html).not.toContain('https://esempio.it/prenota')
    expect(r.html).toContain('https://crm.it/e/c/tok0')
    expect(r.html).toContain('https://crm.it/u') // the unsubscribe link is never tracked
  })

  test('the colour of the business is on the button, and the logo is there', () => {
    const r = renderEmail(email, { brand, merge, promotional: false })
    expect(r.html.toLowerCase()).toContain('#c4253f')
    expect(r.html).toContain('https://cdn.esempio.it/logo.png')
  })

  test('without a logo the logo block disappears', () => {
    const r = renderEmail(email, { brand: { ...brand, logoUrl: null }, merge, promotional: false })
    expect(r.html).not.toContain('logo.png')
  })

  test('a button to the site placeholder links to the site, or disappears without a site', () => {
    const toSite: EmailContent = { subject: 'x', blocks: [{ id: 'b', type: 'button', label: 'Visita il sito', href: '{{sito}}', align: 'center' }] }
    expect(renderEmail(toSite, { brand, merge, promotional: false }).html).toContain('https://esempio.it')
    expect(renderEmail(toSite, { brand, merge: { attivita: 'X' }, promotional: false }).html).not.toContain('Visita il sito')
  })

  test('the footer is always last, with the business details', () => {
    const r = renderEmail(email, { brand, merge, promotional: true, unsubscribeUrl: 'https://crm.it/u' })
    expect(r.html.lastIndexOf('Via Roma 1, Cagliari')).toBeGreaterThan(r.html.lastIndexOf('Prenota'))
  })

  test('a non promotional email has no unsubscribe link', () => {
    const r = renderEmail(email, { brand, merge, promotional: false })
    expect(r.html).not.toContain('Non voglio più ricevere queste email')
  })
})
