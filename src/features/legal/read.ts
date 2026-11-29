import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { renderMarkdown } from '@/lib/markdown-lite'
import { LEGAL_PAGES, legalLink, type LegalPageKey } from './documents'

export async function legalPage(key: LegalPageKey) {
  const md = await readFile(path.join(process.cwd(), 'docs', 'legale', LEGAL_PAGES[key].file), 'utf8')
  return renderMarkdown(md, legalLink)
}
