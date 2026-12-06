// The sums of a quote (plan tappa 7, Task 4). Pure: the same numbers on the page, in the PDF and in Excel.
// Prices in cents, VAT excluded. Every line is rounded to the cent; the discount on the whole quote is spread over
// the VAT rates so that the parts always add up to the total.

const B0 = BigInt(0)
const B2 = BigInt(2)
const B100 = BigInt(100)
const B1000 = BigInt(1000)
const B10000 = BigInt(10000)

export type VatRate = 22 | 10 | 5 | 4 | 0
export const VAT_RATES: VatRate[] = [22, 10, 5, 4, 0]

export type TotalsLine = { quantity: number | string; unitPriceCents: number; discountPercent?: number | string; vatRate: VatRate; vatNote?: string | null }
export type RateTotal = { rate: VatRate; taxableCents: number; vatCents: number; note: string | null }
export type QuoteTotals = {
  lines: { netCents: number }[]
  /** Sum of the lines, before the discount on the whole quote. */
  subtotalCents: number
  discountCents: number
  byRate: RateTotal[]
  taxableCents: number
  vatCents: number
  totalCents: number
}

/** "1,5" or 1.5 → 1500 thousandths; at most 3 decimals. */
export function toMilli(q: number | string): bigint {
  const s = String(q).trim().replace(',', '.')
  if (!/^\d+(\.\d{1,3})?$/.test(s)) throw new Error(`Quantità non valida: ${q}`)
  const [i, d = ''] = s.split('.')
  return BigInt(i) * B1000 + BigInt((d + '000').slice(0, 3))
}

/** "12,5" or 12.5 → 1250 hundredths of a percent; from 0 to 100. */
export function toBasisPoints(p: number | string | undefined): bigint {
  if (p === undefined || p === '' || p === null) return B0
  const s = String(p).trim().replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error(`Sconto non valido: ${p}`)
  const [i, d = ''] = s.split('.')
  const bp = BigInt(i) * B100 + BigInt((d + '00').slice(0, 2))
  if (bp > B10000) throw new Error(`Sconto oltre il 100%: ${p}`)
  return bp
}

/** a / b rounded half up, for non-negative numbers. */
const div = (a: bigint, b: bigint) => (a * B2 + b) / (B2 * b)

export function lineNetCents(l: TotalsLine): number {
  const gross = toMilli(l.quantity) * BigInt(l.unitPriceCents) * (B10000 - toBasisPoints(l.discountPercent))
  return Number(div(gross, B1000 * B10000))
}

export function quoteTotals(lines: TotalsLine[], discountPercent: number | string = 0): QuoteTotals {
  const nets = lines.map(lineNetCents)
  const subtotal = nets.reduce((s, n) => s + n, 0)
  const discount = Number(div(BigInt(subtotal) * toBasisPoints(discountPercent), B10000))

  // Net of each rate, in the order of VAT_RATES.
  const rates = VAT_RATES.filter(r => lines.some(l => l.vatRate === r))
  const netOf = (r: VatRate) => lines.reduce((s, l, i) => (l.vatRate === r ? s + nets[i] : s), 0)
  // The discount spread by the largest remainder: the shares add up to `discount` exactly.
  const shares = rates.map(r => {
    const exact = subtotal === 0 ? 0 : (netOf(r) * discount) / subtotal
    return { r, base: Math.floor(exact), rest: exact - Math.floor(exact) }
  })
  let left = discount - shares.reduce((s, x) => s + x.base, 0)
  for (const x of [...shares].sort((a, b) => b.rest - a.rest)) {
    if (left <= 0) break
    x.base += 1
    left -= 1
  }
  const byRate: RateTotal[] = rates.map(r => {
    const taxable = netOf(r) - shares.find(x => x.r === r)!.base
    return {
      rate: r,
      taxableCents: taxable,
      vatCents: Number(div(BigInt(taxable) * BigInt(r), B100)),
      note: r === 0 ? (lines.find(l => l.vatRate === 0 && l.vatNote)?.vatNote ?? null) : null,
    }
  })
  const taxable = byRate.reduce((s, x) => s + x.taxableCents, 0)
  const vat = byRate.reduce((s, x) => s + x.vatCents, 0)
  return {
    lines: nets.map(n => ({ netCents: n })),
    subtotalCents: subtotal,
    discountCents: discount,
    byRate,
    taxableCents: taxable,
    vatCents: vat,
    totalCents: taxable + vat,
  }
}

/** The VAT rate as shown in the forms and the lists of products. */
export const vatLabel = (r: VatRate) => (r === 0 ? 'Esente (0%)' : `${r}%`)
