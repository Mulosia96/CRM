import type { LandingContent, PageBlock, PageBlockType, Section } from './blocks'

// Changes to a landing page in the editor (tappa 13, Task 3). Pure functions: each returns a new page.
// No 'server-only': the editor uses them, the unit tests check them.

export const PAGE_BLOCK_LABEL: Record<PageBlockType, string> = {
  heading: 'Titolo',
  text: 'Testo',
  image: 'Immagine',
  button: 'Pulsante',
  video: 'Video',
  form: 'Modulo',
  countdown: 'Conto alla rovescia',
  reviews: 'Recensioni',
  spacer: 'Spazio',
  divider: 'Divisore',
  logo: 'Logo',
  footer: 'Piè di pagina',
}

export const ADDABLE_PAGE_BLOCKS: PageBlockType[] = [
  'heading',
  'text',
  'image',
  'button',
  'video',
  'form',
  'countdown',
  'reviews',
  'spacer',
  'divider',
  'logo',
  'footer',
]

export const BACKGROUND_LABEL: Record<Section['background'], string> = { light: 'Chiaro', dark: 'Scuro', brand: 'Colore dell’attività', image: 'Immagine' }

export const newId = (p = 'b') => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

export function newPageBlock(type: PageBlockType): PageBlock {
  const id = newId()
  switch (type) {
    case 'heading':
      return { id, type, text: 'Un titolo', level: '2', align: 'center' }
    case 'text':
      return { id, type, html: '<p>Scrivi qui il testo.</p>', align: 'left' }
    case 'image':
      return { id, type, url: '', alt: '', width: 'full' }
    case 'button':
      return { id, type, label: 'Scopri di più', href: '#modulo', align: 'center' }
    case 'video':
      return { id, type, url: '', title: '' }
    case 'form':
      return { id, type, formId: '', button: 'Invia' }
    case 'countdown':
      return { id, type, until: new Date(Date.now() + 7 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z'), label: 'Mancano', ended: 'È finita!' }
    case 'reviews':
      return { id, type, items: [{ name: 'Nome del cliente', text: 'Scrivi qui la recensione.', stars: 5 }] }
    case 'spacer':
      return { id, type, size: 'm' }
    case 'footer':
      return { id, type, text: '' }
    default:
      return { id, type } as PageBlock
  }
}

export function newSection(columns = 1): Section {
  return { id: newId('s'), background: 'light', columns: Array.from({ length: columns }, () => []) }
}

const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** What a block says in a few words: "Titolo Le offerte di Natale". */
export function pageBlockSummary(b: PageBlock): string {
  const detail =
    b.type === 'heading'
      ? b.text
      : b.type === 'text'
        ? plain(b.html)
        : b.type === 'button'
          ? b.label
          : b.type === 'image'
            ? b.alt || (b.url ? '' : 'da caricare')
            : b.type === 'video'
              ? b.title
              : ''
  const short = detail.length > 50 ? detail.slice(0, 47) + '…' : detail
  return short ? `${PAGE_BLOCK_LABEL[b.type]} ${short}` : PAGE_BLOCK_LABEL[b.type]
}

/** Where a block is: section, column, position. */
export type Place = { section: number; column: number; index: number }

export function findBlock(c: LandingContent, id: string): Place | null {
  for (let s = 0; s < c.sections.length; s++)
    for (let col = 0; col < c.sections[s].columns.length; col++) {
      const i = c.sections[s].columns[col].findIndex(b => b.id === id)
      if (i >= 0) return { section: s, column: col, index: i }
    }
  return null
}

const withColumns = (c: LandingContent, fn: (sections: PageBlock[][][]) => void): LandingContent => {
  const cols = c.sections.map(s => s.columns.map(col => col.slice()))
  fn(cols)
  return { ...c, sections: c.sections.map((s, i) => ({ ...s, columns: cols[i] })) }
}

/** The block moved to a column (of any section), at a position (default: at the end). */
export function moveBlockTo(c: LandingContent, id: string, to: { section: number; column: number; index?: number }): LandingContent {
  const from = findBlock(c, id)
  if (!from || !c.sections[to.section]?.columns[to.column]) return c
  return withColumns(c, cols => {
    const [b] = cols[from.section][from.column].splice(from.index, 1)
    const target = cols[to.section][to.column]
    const at = to.index === undefined ? target.length : Math.max(0, Math.min(to.index, target.length))
    target.splice(at, 0, b)
  })
}

/** "Sposta su" / "Sposta giù": inside its column; at the edge, into the column or section before or after. */
export function nudgeBlock(c: LandingContent, id: string, dir: -1 | 1): LandingContent {
  const p = findBlock(c, id)
  if (!p) return c
  const col = c.sections[p.section].columns[p.column]
  const next = p.index + dir
  if (next >= 0 && next < col.length) return moveBlockTo(c, id, { section: p.section, column: p.column, index: next })
  // To the previous / next column of the same section, then to the previous / next section.
  if (dir === -1) {
    if (p.column > 0) return moveBlockTo(c, id, { section: p.section, column: p.column - 1 })
    if (p.section > 0) {
      const s = p.section - 1
      return moveBlockTo(c, id, { section: s, column: c.sections[s].columns.length - 1 })
    }
  } else {
    if (p.column < c.sections[p.section].columns.length - 1) return moveBlockTo(c, id, { section: p.section, column: p.column + 1, index: 0 })
    if (p.section < c.sections.length - 1) return moveBlockTo(c, id, { section: p.section + 1, column: 0, index: 0 })
  }
  return c
}

export function canNudge(c: LandingContent, id: string, dir: -1 | 1): boolean {
  return nudgeBlock(c, id, dir) !== c
}

export function removeBlock(c: LandingContent, id: string): LandingContent {
  const p = findBlock(c, id)
  if (!p) return c
  return withColumns(c, cols => void cols[p.section][p.column].splice(p.index, 1))
}

export function updateBlock(c: LandingContent, b: PageBlock): LandingContent {
  const p = findBlock(c, b.id)
  if (!p) return c
  return withColumns(c, cols => void (cols[p.section][p.column][p.index] = b))
}

export function addBlock(c: LandingContent, at: { section: number; column: number; index?: number }, b: PageBlock): LandingContent {
  if (!c.sections[at.section]?.columns[at.column]) return c
  return withColumns(c, cols => {
    const target = cols[at.section][at.column]
    target.splice(at.index ?? target.length, 0, b)
  })
}

/** 1, 2 or 3 columns: fewer columns gather the blocks of the removed ones in the last one kept. */
export function setColumns(c: LandingContent, section: number, n: 1 | 2 | 3): LandingContent {
  const s = c.sections[section]
  if (!s) return c
  let columns = s.columns.map(col => col.slice())
  if (n > columns.length) columns = [...columns, ...Array.from({ length: n - columns.length }, () => [] as PageBlock[])]
  else if (n < columns.length) {
    const extra = columns.slice(n).flat()
    columns = columns.slice(0, n)
    columns[n - 1] = [...columns[n - 1], ...extra]
  }
  return { ...c, sections: c.sections.map((x, i) => (i === section ? { ...x, columns } : x)) }
}

export function moveSection(c: LandingContent, from: number, to: number): LandingContent {
  if (to < 0 || to >= c.sections.length || from === to) return c
  const sections = c.sections.slice()
  const [s] = sections.splice(from, 1)
  sections.splice(to, 0, s)
  return { ...c, sections }
}
