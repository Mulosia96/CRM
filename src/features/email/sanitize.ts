import sanitizeHtml from 'sanitize-html'

/** The small, safe subset the text block keeps: paragraphs, line breaks, bold, italic and links (https, mailto, tel). */
export function sanitizeTextHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'strong', 'em', 'a'],
    allowedAttributes: { a: ['href'] },
    allowedSchemes: ['https', 'mailto', 'tel'],
    allowedSchemesAppliedToAttributes: ['href'],
    allowProtocolRelative: false,
  })
}
