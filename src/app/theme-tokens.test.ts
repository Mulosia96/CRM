import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { contrastRatio } from '@/lib/contrast'

// The Studio colours live only in globals.css: this test reads them from there, so a colour
// changed later cannot silently make text unreadable in one of the two themes.
const css = readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8')

function tokens(selector: ':root' | '.dark'): Record<string, string> {
  // The light block is shared with .force-light (charts downloaded as images): ":root, … .force-light {".
  const start = css.indexOf(selector === ':root' ? '.force-light {' : `${selector} {`)
  if (start < 0) throw new Error(`${selector} not found`)
  const block = css.slice(start, css.indexOf('}', start))
  const out: Record<string, string> = {}
  for (const m of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim()
  return out
}

const PAIRS: [fg: string, bg: string, min: number][] = [
  ['foreground', 'background', 4.5],
  ['foreground', 'card', 4.5],
  ['muted-foreground', 'background', 4.5],
  ['muted-foreground', 'card', 4.5],
  ['primary-foreground', 'primary', 4.5],
  ['destructive', 'background', 4.5],
  ['destructive', 'card', 4.5],
  ['success', 'card', 4.5],
  ['warning', 'card', 4.5],
  ['success-foreground', 'success', 4.5],
  ['warning-foreground', 'warning', 4.5],
  ['input', 'card', 3],
  ['border', 'card', 1.2],
]

describe.each([
  ['chiaro', ':root' as const],
  ['scuro', '.dark' as const],
])('tema %s', (_name, selector) => {
  const t = tokens(selector)

  test.each(PAIRS)('%s su %s ≥ %s:1', (fg, bg, min) => {
    expect(t[fg], `--${fg}`).toMatch(/^#[0-9a-f]{6}$/i)
    expect(t[bg], `--${bg}`).toMatch(/^#[0-9a-f]{6}$/i)
    expect(contrastRatio(t[fg], t[bg])).toBeGreaterThanOrEqual(min)
  })
})

test('i colori della bozza Studio sono quelli approvati', () => {
  const light = tokens(':root')
  const dark = tokens('.dark')
  expect([light.background, light.card, light.foreground].map(s => s.toLowerCase())).toEqual(['#f5f4fa', '#ffffff', '#1d1a33'])
  expect([dark.background, dark.card, dark.foreground].map(s => s.toLowerCase())).toEqual(['#17152b', '#211e3b', '#eeeaf7'])
})
