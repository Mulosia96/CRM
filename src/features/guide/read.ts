import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { renderMarkdown } from '@/lib/markdown-lite'
import { cleanGuide, searchSections, splitSections, type GuideHit, type GuideSection } from './search'
import { GUIDE_PAGES, type GuideSlug } from './sections'

const load = (file: string) => readFile(path.join(process.cwd(), 'docs', file), 'utf8').then(cleanGuide)

/** Links between guide files (`report.md`) become guide pages. */
function guideLink(href: string): string {
  const [file, anchor] = href.split('#')
  const page = GUIDE_PAGES.find(p => p.file === file || p.file.endsWith(`/${file}`))
  return page ? `/guida/${page.slug}${anchor ? `#${anchor}` : ''}` : href
}

export function findGuidePage(slug: string) {
  return GUIDE_PAGES.find(p => p.slug === slug) ?? null
}

export async function guidePage(slug: GuideSlug) {
  const page = GUIDE_PAGES.find(p => p.slug === slug)!
  return { ...page, ...renderMarkdown(await load(page.file), guideLink) }
}

// The files change only with a new version of the CRM: read once per server.
let sections: Promise<GuideSection[]> | null = null

async function allSections(): Promise<GuideSection[]> {
  sections ??= Promise.all(GUIDE_PAGES.map(async p => splitSections(p.slug, p.title, await load(p.file)))).then(s => s.flat())
  return sections.catch(e => {
    sections = null
    throw e
  })
}

export async function searchGuide(q: string, limit = 5): Promise<GuideHit[]> {
  return searchSections(await allSections(), q, limit)
}

/** The sections closest to a question, with their whole text (cut), for the help chat. */
export async function guideSectionsFor(q: string, limit = 6): Promise<(GuideSection & { href: string })[]> {
  const all = await allSections()
  return searchSections(all, q, limit, true).map(h => {
    const s = all.find(x => x.slug === h.slug && x.id === h.id && x.heading === h.heading)!
    return { ...s, text: s.text.slice(0, 2500), href: `/guida/${s.slug}${s.id ? `#${s.id}` : ''}` }
  })
}
