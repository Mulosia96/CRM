import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

// The colours of the report charts (globals.css) were chosen with a colour-blindness check; this keeps the basics
// true if someone changes them: 7 different series per theme, each readable against the card (contrast 3:1).

const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8')
const block = (selector: string) => css.slice(css.indexOf(`${selector} {`), css.indexOf('}', css.indexOf(`${selector} {`)))
const token = (b: string, name: string) => b.match(new RegExp(`--${name}: (#[0-9a-f]{6})`))?.[1]

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

for (const selector of ['.force-light', '.dark']) {
  test(`series of ${selector}: 7 different colours, readable on the card`, () => {
    const b = block(selector)
    const card = token(b, 'card')!
    const series = [1, 2, 3, 4, 5, 6, 7].map(i => token(b, `series-${i}`)!)
    expect(new Set(series).size).toBe(7)
    for (const s of series) expect(contrast(s, card)).toBeGreaterThanOrEqual(3)
    const seq = [1, 2, 3, 4, 5].map(i => luminance(token(b, `seq-${i}`)!))
    // One hue that goes from little to a lot: lighter to darker in the light theme, the other way in the dark one.
    const sorted = [...seq].sort((p, q) => (selector === '.force-light' ? q - p : p - q))
    expect(seq).toEqual(sorted)
  })
}
