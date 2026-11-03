import mjml2html from 'mjml'
import type { Block, ColumnBlock, EmailContent } from './blocks'
import type { Brand } from './brand'
import { applyMerge, type MergeData } from './merge'
import { sanitizeTextHtml } from './sanitize'

export type RenderOptions = {
  brand: Brand
  merge: MergeData
  /** Promotional emails carry the unsubscribe link in the footer. */
  promotional: boolean
  unsubscribeUrl?: string
  /** Replaces every https link (never the unsubscribe one) with a tracked one; `index` is its position in `links`. */
  trackLink?: (url: string, index: number) => string
  openPixelUrl?: string
}

export type RenderedEmail = { html: string; text: string; links: string[] }

const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
const TEXT_COLOR = '#1d1a33'
const MUTED = '#625d80'
const SPACER = { s: '8px', m: '20px', l: '40px' } as const

const escapeHtml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** HTML (via MJML, for Gmail, Outlook and Apple Mail) and plain text of an email, with the person's fields filled. */
export function renderEmail(email: EmailContent, opts: RenderOptions): RenderedEmail {
  const links: string[] = []
  const textParts: string[] = []
  const { merge, brand } = opts

  /** Final href of a link: the site placeholder resolved, then tracked. null = no link. */
  const link = (raw: string | undefined): string | null => {
    if (!raw) return null
    const url = raw === '{{sito}}' ? (merge.sito ?? null) : raw
    // User content is https only (emailSchema); service emails carry links to the CRM, http in development.
    if (!url || !/^https?:\/\//.test(url)) return url && /^(mailto|tel):/.test(url) ? url : null
    links.push(url)
    return opts.trackLink ? opts.trackLink(url, links.length - 1) : url
  }
  const plain = (text: string) => applyMerge(text, merge)
  const html = (text: string) => applyMerge(escapeHtml(text), merge, escapeHtml)

  const textHtml = (raw: string): string => {
    const clean = applyMerge(sanitizeTextHtml(raw), merge, escapeHtml)
    const tracked = clean.replace(/href="([^"]+)"/g, (_m, url: string) => {
      const final = link(url.replace(/&amp;/g, '&'))
      return final ? `href="${escapeHtml(final)}"` : ''
    })
    textParts.push(toPlainText(tracked))
    return tracked
  }

  const button = (b: Extract<Block, { type: 'button' }>): string | null => {
    const href = link(b.href)
    if (!href) return null
    textParts.push(`${plain(b.label)}: ${href}`)
    return `<mj-button href="${escapeHtml(href)}" align="${b.align}" background-color="${brand.primaryColor}" color="#ffffff" border-radius="8px" font-weight="600" font-size="16px" inner-padding="12px 24px">${html(b.label)}</mj-button>`
  }
  const image = (b: Extract<Block, { type: 'image' }>): string => {
    const href = link(b.href)
    return `<mj-image src="${escapeHtml(b.url)}" alt="${escapeHtml(b.alt)}" ${b.width === 'half' ? 'width="280px"' : ''} ${href ? `href="${escapeHtml(href)}"` : ''} border-radius="8px" />`
  }
  const columnBlock = (b: ColumnBlock): string | null => {
    if (b.type === 'text') return `<mj-text align="${b.align}">${textHtml(b.html)}</mj-text>`
    if (b.type === 'image') return image(b)
    return button(b)
  }

  const section = (inner: string | null) => (inner ? `<mj-section padding="0 24px"><mj-column>${inner}</mj-column></mj-section>` : '')

  const body = email.blocks
    .filter(b => b.type !== 'footer')
    .map(b => {
      switch (b.type) {
        case 'heading':
          textParts.push(plain(b.text).toUpperCase())
          return section(`<mj-text align="${b.align}" font-size="24px" font-weight="700" line-height="1.3">${html(b.text)}</mj-text>`)
        case 'text':
          return section(`<mj-text align="${b.align}">${textHtml(b.html)}</mj-text>`)
        case 'image':
          return section(image(b))
        case 'button':
          return section(button(b))
        case 'columns': {
          const col = (items: ColumnBlock[]) => `<mj-column>${items.map(columnBlock).filter(Boolean).join('')}</mj-column>`
          return `<mj-section padding="0 24px">${col(b.left)}${col(b.right)}</mj-section>`
        }
        case 'divider':
          return section(`<mj-divider border-color="#e4e1f0" border-width="1px" />`)
        case 'spacer':
          return section(`<mj-spacer height="${SPACER[b.size]}" />`)
        case 'social': {
          const items = (
            [
              ['Facebook', b.facebook],
              ['Instagram', b.instagram],
              ['WhatsApp', b.whatsapp],
              ['Sito', b.website],
            ] as const
          ).flatMap(([label, url]) => {
            const final = link(url)
            return final ? [[label, final] as const] : []
          })
          if (items.length === 0) return ''
          textParts.push(items.map(([label, url]) => `${label}: ${url}`).join('\n'))
          return section(
            `<mj-text align="center">${items.map(([label, url]) => `<a href="${escapeHtml(url)}" style="color:${brand.primaryColor};font-weight:600;text-decoration:none">${label}</a>`).join(' &nbsp;·&nbsp; ')}</mj-text>`,
          )
        }
        case 'logo':
          return brand.logoUrl ? section(`<mj-image src="${escapeHtml(brand.logoUrl)}" alt="${escapeHtml(brand.senderName)}" width="160px" />`) : ''
      }
    })
    .join('\n')

  // The footer is always last: who sends, where to find them, and how to stop promotional emails.
  const footerLines = [escapeHtml(brand.senderName), ...(brand.footerText ? brand.footerText.split('\n').map(l => escapeHtml(l.trim())) : [])]
  const unsubscribe =
    opts.promotional && opts.unsubscribeUrl
      ? `<br/><br/><a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:${MUTED}">Non voglio più ricevere queste email</a>`
      : ''
  textParts.push([brand.senderName, brand.footerText].filter(Boolean).join('\n'))
  if (opts.promotional && opts.unsubscribeUrl) textParts.push(`Per non ricevere più queste email: ${opts.unsubscribeUrl}`)
  const footer = `<mj-section padding="16px 24px 24px"><mj-column><mj-divider border-color="#e4e1f0" border-width="1px" padding="0 0 16px" /><mj-text align="center" font-size="13px" color="${MUTED}" line-height="1.5">${footerLines.join('<br/>')}${unsubscribe}</mj-text></mj-column></mj-section>`

  const pixel = opts.openPixelUrl
    ? `<mj-raw><img src="${escapeHtml(opts.openPixelUrl)}" width="1" height="1" alt="" style="display:block;border:0" /></mj-raw>`
    : ''

  const mjml = `<mjml lang="it">
  <mj-head>
    <mj-title>${html(email.subject)}</mj-title>
    ${email.preheader ? `<mj-preview>${html(email.preheader)}</mj-preview>` : ''}
    <mj-attributes>
      <mj-all font-family="${FONT}" />
      <mj-text font-size="16px" line-height="1.6" color="${TEXT_COLOR}" />
    </mj-attributes>
  </mj-head>
  <mj-body background-color="#f4f4f7" width="600px">
    <mj-wrapper background-color="#ffffff" padding="24px 0 0" border-radius="12px">
      ${body}
      ${footer}
    </mj-wrapper>
    ${pixel}
  </mj-body>
</mjml>`

  const out = mjml2html(mjml, { validationLevel: 'strict', keepComments: false })
  if (out.errors.length > 0) throw new Error(`MJML: ${out.errors.map(e => e.formattedMessage).join('; ')}`)
  return {
    html: out.html,
    text: textParts
      .filter(p => p.trim() !== '')
      .join('\n\n')
      .trim(),
    links,
  }
}

/** Plain text of a sanitized text block: paragraphs and line breaks kept, links as "text (url)". */
function toPlainText(html: string): string {
  return html
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g, (_m, url: string, label: string) => `${label} (${url.replace(/&amp;/g, '&')})`)
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/p>\s*<p>/g, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim()
}
