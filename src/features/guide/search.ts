import { fold } from '@/features/search/actions-registry'
import { renderMarkdown } from '@/lib/markdown-lite'

export type GuideSection = { slug: string; page: string; heading: string; id: string; text: string }
export type GuideHit = { slug: string; page: string; heading: string; id: string; snippet: string }

/** The line every guide file opens with is for us, not for the person reading. */
export function cleanGuide(md: string): string {
  return md.replace(/^Guida per chi usa il CRM\.[^\n]*\n/m, '')
}

/** One entry for each heading of a page (## and ###), with its plain text, for the search. */
export function splitSections(slug: string, page: string, md: string): GuideSection[] {
  const { headings } = renderMarkdown(md)
  const ids = headings.filter(h => h.level >= 2).map(h => h.id)
  const sections: GuideSection[] = []
  let current: GuideSection = { slug, page, heading: page, id: '', text: '' }
  let n = 0
  for (const line of md.split('\n')) {
    const h = /^(#{1,4})\s+(.*)$/.exec(line)
    if (h && h[1].length >= 2) {
      if (current.text.trim() || current.id) sections.push(current)
      current = { slug, page, heading: h[2].replace(/[*`]/g, ''), id: ids[n++] ?? '', text: '' }
    } else if (!h) current.text += ' ' + line.replace(/[*`|#]/g, '').trim()
  }
  sections.push(current)
  return sections.map(s => ({ ...s, text: s.text.replace(/\s+/g, ' ').trim() }))
}

// Words that say nothing about what is looked for ("come esporto i contatti?").
const STOP = new Set(
  'come cosa dove quando perche chi il lo la i gli le un una uno di da del della dei delle in con per su a al alla e o mi si ci non posso faccio fare'.split(
    ' ',
  ),
)

/** The stem of an Italian word, enough for "esporto" to find "esportare" and "export". */
const stem = (w: string) => (w.length > 5 ? w.slice(0, w.length - 2) : w.length > 4 ? w.slice(0, 4) : w)

/**
 * Sections that answer the question: every meaningful word counts, more in the heading than in the text.
 * "come esporto" finds the section about export even if the words are not the same.
 */
export function searchSections(sections: GuideSection[], q: string, limit = 5, loose = false): GuideHit[] {
  const words = fold(q)
    .split(/[^a-z0-9]+/)
    .filter(w => w.length > 1 && !STOP.has(w))
    .map(stem)
  if (words.length === 0) return []
  const scored = sections
    .map(s => {
      const head = fold(s.heading)
      const body = fold(s.text)
      const page = fold(s.page)
      let score = 0
      let found = 0
      for (const w of words) {
        const inHead = head.includes(w) || page.includes(w)
        const inBody = body.includes(w)
        if (inHead || inBody) found++
        score += (inHead ? 3 : 0) + (inBody ? 1 : 0)
      }
      return { s, score, found }
    })
    // Loose (the help chat): any section with at least one word, best first; the AI picks what answers.
    .filter(x => (loose ? x.found > 0 : x.found === words.length || (words.length > 2 && x.found >= words.length - 1)))
    .sort((a, b) => b.found - a.found || b.score - a.score)
  return scored.slice(0, limit).map(({ s }) => ({ slug: s.slug, page: s.page, heading: s.heading, id: s.id, snippet: snippet(s.text, words) }))
}

function snippet(text: string, words: string[]): string {
  const folded = fold(text)
  const at = Math.min(...words.map(w => folded.indexOf(w)).filter(i => i >= 0), text.length)
  const start = at > 60 ? text.lastIndexOf(' ', at - 40) + 1 : 0
  const cut = text.slice(start, start + 160)
  return `${start > 0 ? '…' : ''}${cut}${start + 160 < text.length ? '…' : ''}`
}
