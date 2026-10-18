// Thousands separator always, also for 4-digit amounts (CLDR Italian starts at 5 digits), so columns line up.
const EURO = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' })

/** Cents → "12,50 €". */
export function formatEuro(cents: number): string {
  return EURO.format(cents / 100)
}

const WITH_COMMA = /^(\d{1,3}(\.\d{3})+|\d+),(\d{1,2})$|^(\d{1,3}(\.\d{3})+|\d+)$/
const DOT_DECIMAL = /^\d+(\.\d{1,2})?$/
const DOT_THOUSANDS = /^\d{1,3}(\.\d{3})+$/

/**
 * Amount typed by a person → cents: "12,5", "12.50", "€ 12", "1.234,56".
 * Negative amounts and text → null.
 */
export function parseEuroToCents(raw: string | number): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? Math.round(raw * 100) : null
  const value = raw.replace(/€/g, '').replace(/\s/g, '')
  if (!value) return null
  let normalized: string | null = null
  if (value.includes(',')) {
    if (WITH_COMMA.test(value)) normalized = value.replace(/\./g, '').replace(',', '.')
  } else if (DOT_THOUSANDS.test(value) && !DOT_DECIMAL.test(value)) {
    normalized = value.replace(/\./g, '')
  } else if (DOT_DECIMAL.test(value)) {
    normalized = value
  }
  if (normalized === null) return null
  const n = Number(normalized)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null
}
