// Reading HTML without libraries (from the site analysis of Sito-web): enough for titles, meta tags, links, images.

export type Attrs = Record<string, string>
export type Doc = {
  raw: string
  clean: string
  text: string
  tags: (name: string) => Attrs[]
  pairs: (name: string) => { attrs: Attrs; text: string }[]
  scripts: Attrs[]
  jsonLd: string[]
}

const decode = (s: string) =>
  String(s)
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&copy;/gi, '©')
    .replace(/&#(\d+);/g, (_, n) => safeChar(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => safeChar(parseInt(n, 16)))
const safeChar = (n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '')

function attrs(tag: string): Attrs {
  const out: Attrs = {}
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
  const inner = tag.replace(/^<\s*[\w:-]+/, '').replace(/\/?>$/, '')
  let m: RegExpExecArray | null
  while ((m = re.exec(inner))) {
    const k = m[1].toLowerCase()
    if (!(k in out)) out[k] = decode(m[2] ?? m[3] ?? m[4] ?? '')
  }
  return out
}

export function parseHtml(html: string): Doc {
  const raw = String(html || '')
  const jsonLd: string[] = []
  raw.replace(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi, (_, body: string) => {
    jsonLd.push(body)
    return ''
  })
  const clean = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript\s*>/gi, ' ')
  const tags = (name: string) => (clean.match(new RegExp(`<${name}\\b[^>]*>`, 'gi')) || []).map(attrs)
  const text = decode(clean.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
  const scripts = (raw.match(/<script\b[^>]*>/gi) || []).map(attrs)
  const pairs = (name: string) => {
    const out: { attrs: Attrs; text: string }[] = []
    const re = new RegExp(`<${name}\\b([^>]*)>([\\s\\S]*?)<\\/${name}\\s*>`, 'gi')
    let m: RegExpExecArray | null
    while ((m = re.exec(clean)))
      out.push({
        attrs: attrs(`<${name}${m[1]}>`),
        text: decode(m[2].replace(/<[^>]+>/g, ' '))
          .replace(/\s+/g, ' ')
          .trim(),
      })
    return out
  }
  return { raw, clean, text, tags, pairs, scripts, jsonLd }
}

export function meta(doc: Doc, name: string): string | null {
  const m = doc.tags('meta').find(a => (a.name || '').toLowerCase() === name || (a.property || '').toLowerCase() === name)
  return m ? (m.content || '').trim() : null
}

/** The links of a page as absolute addresses without the #part, with the base of the page. */
export function linksOf(doc: Doc, pageUrl: string): string[] {
  const base = doc.tags('base')[0]?.href
  let from: URL
  try {
    from = new URL(base || pageUrl, pageUrl)
  } catch {
    return []
  }
  const out = new Set<string>()
  for (const a of doc.tags('a')) {
    const href = (a.href || '').trim()
    if (!href || /^(mailto|tel|javascript|data|sms|whatsapp):/i.test(href) || href.startsWith('#')) continue
    if ('download' in a) continue
    try {
      const u = new URL(href, from)
      if (u.protocol !== 'http:' && u.protocol !== 'https:') continue
      u.hash = ''
      out.add(u.href)
    } catch {
      /* not an address */
    }
  }
  return [...out]
}
