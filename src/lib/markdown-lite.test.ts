import { describe, expect, test } from 'vitest'
import { renderMarkdown } from './markdown-lite'

describe('renderMarkdown', () => {
  test('headings with ids, paragraphs, bold and lists', () => {
    const { html, headings } = renderMarkdown('# Titolo\n\nUn **testo**\nsu due righe.\n\n## 1. Oggetto\n\n- uno\n- due\n\n1. primo\n2. secondo')
    expect(headings).toEqual([
      { level: 1, text: 'Titolo', id: 'titolo' },
      { level: 2, text: '1. Oggetto', id: '1-oggetto' },
    ])
    expect(html).toContain('<p>Un <strong>testo</strong> su due righe.</p>')
    expect(html).toContain('<ul><li>uno</li><li>due</li></ul>')
    expect(html).toContain('<ol><li>primo</li><li>secondo</li></ol>')
  })

  test('tables and links through the map', () => {
    const { html } = renderMarkdown('| A | B |\n| --- | --- |\n| [x](altro.md) | 2 |', h => (h === 'altro.md' ? '/altro' : h))
    expect(html).toContain('<th>A</th>')
    expect(html).toContain('<td><a href="/altro">x</a></td>')
  })

  test('HTML in the text stays text, and odd links lead nowhere', () => {
    const { html } = renderMarkdown('<script>alert(1)</script> [clic](javascript:alert(1))')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('href="#"')
  })
})
