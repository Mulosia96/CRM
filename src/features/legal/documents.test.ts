import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { LEGAL_PAGES, LEGAL_VERSIONS, legalLink } from './documents'

describe('legal documents', () => {
  test('the version to accept is the one written in the file', () => {
    for (const key of ['terms', 'dpa'] as const) {
      const text = readFileSync(path.join(process.cwd(), 'docs', 'legale', LEGAL_PAGES[key].file), 'utf8')
      expect(text).toContain(`Versione ${LEGAL_VERSIONS[key]}.`)
    }
  })

  test('links between documents become pages of the CRM', () => {
    expect(legalLink('condizioni-servizio.md')).toBe('/condizioni')
    expect(legalLink('https://example.com')).toBe('https://example.com')
  })
})
