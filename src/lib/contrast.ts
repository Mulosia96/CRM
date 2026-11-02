// WCAG 2.x contrast between two colours written as hex (#rgb or #rrggbb).

function channel(c: number): number {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  let h = hex.replace('#', '')
  if (h.length === 3) h = [...h].map(x => x + x).join('')
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

/** Contrast ratio from 1 (same colour) to 21 (black on white). */
export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const [a, b] = [luminance(foregroundHex), luminance(backgroundHex)].sort((x, y) => y - x)
  return (a + 0.05) / (b + 0.05)
}
