/**
 * A small Markdown reader for our own documents (legal pages and the guide): headings, paragraphs, lists,
 * tables, bold, italic, code and links. Text is escaped first, so nothing in a file becomes HTML by itself.
 */

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export type LinkMap = (href: string) => string

function inline(text: string, link: LinkMap): string {
  let s = escape(text)
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>')
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(/(^|[^*\w])\*([^*]+)\*(?!\w)/g, '$1<em>$2</em>')
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) => {
    const target = link(href.replace(/&amp;/g, '&'))
    const safe = /^(https?:|mailto:|\/|#)/.test(target) ? target : '#'
    const external = /^https?:/.test(safe)
    return `<a href="${escape(safe)}"${external ? ' rel="noopener" target="_blank"' : ''}>${label}</a>`
  })
  return s
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

export type Heading = { level: number; text: string; id: string }

export function renderMarkdown(md: string, link: LinkMap = h => h): { html: string; headings: Heading[] } {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  const headings: Heading[] = []
  let i = 0
  const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l)
  const cells = (l: string) =>
    l
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map(c => c.trim())
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line)
    if (h) {
      const level = h[1].length
      const id = slug(h[2])
      headings.push({ level, text: h[2].replace(/[*`]/g, ''), id })
      out.push(`<h${level} id="${id}">${inline(h[2], link)}</h${level}>`)
      i++
      continue
    }
    if (isTableRow(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const head = cells(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]))
      out.push(
        `<div class="md-table"><table><thead><tr>${head.map(c => `<th>${inline(c, link)}</th>`).join('')}</tr></thead><tbody>${rows
          .map(r => `<tr>${r.map(c => `<td>${inline(c, link)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`,
      )
      continue
    }
    const list = /^\s*([-*]|\d+\.)\s+/.exec(line)
    if (list) {
      const ordered = /\d/.test(list[1])
      const items: string[] = []
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
        let item = lines[i].replace(/^\s*([-*]|\d+\.)\s+/, '')
        i++
        // Continuation lines of the same item (indented, not a new item).
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*]|\d+\.)\s+/.test(lines[i])) item += ' ' + lines[i++].trim()
        items.push(`<li>${inline(item, link)}</li>`)
      }
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`)
      continue
    }
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !/^(#{1,4})\s/.test(lines[i]) && !/^\s*([-*]|\d+\.)\s+/.test(lines[i]) && !isTableRow(lines[i]))
      para.push(lines[i++].trim())
    out.push(`<p>${inline(para.join(' '), link)}</p>`)
  }
  return { html: out.join('\n'), headings }
}
