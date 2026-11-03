import sanitizeHtml from 'sanitize-html'
import type { Block } from './blocks'

/** The small, safe subset the text block keeps: paragraphs, line breaks, bold, italic and links (https, mailto, tel). */
export function sanitizeTextHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'strong', 'em', 'a'],
    allowedAttributes: { a: ['href'] },
    // What the browser writes with the toolbar and the Enter key (b, i, div) becomes what emails use.
    transformTags: { b: 'strong', i: 'em', div: 'p' },
    allowedSchemes: ['https', 'mailto', 'tel'],
    allowedSchemesAppliedToAttributes: ['href'],
    allowProtocolRelative: false,
  })
}

/** Every text block cleaned (also inside columns): what is saved, and what the editor puts in the page. */
export function cleanBlocks(blocks: Block[]): Block[] {
  return blocks.map(b => {
    if (b.type === 'text') return { ...b, html: sanitizeTextHtml(b.html) }
    if (b.type === 'columns') {
      const col = (items: typeof b.left) => items.map(i => (i.type === 'text' ? { ...i, html: sanitizeTextHtml(i.html) } : i))
      return { ...b, left: col(b.left), right: col(b.right) }
    }
    return b
  })
}
