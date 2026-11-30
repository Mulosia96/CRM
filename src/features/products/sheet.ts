import { parseEuroToCents } from '@/lib/money'
import { VAT_RATES, type VatRate } from '@/features/sales/totals'

// Prodotti da Excel o CSV (plan tappa 10, Task 4). Pure: the columns are recognised by name, the same ones as the
// export, so a file exported, changed and imported again updates the products with the same code.

/** Lower case, no accents, single spaces: "Unità di misura" and "unita  di misura" are the same column. */
const normalizeHeader = (h: string) =>
  h
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

export const PRODUCT_COLUMNS = ['Codice', 'Nome', 'Categoria', 'Descrizione', 'Prezzo', 'IVA', 'Dicitura esenzione', 'Unità', 'Costo', 'Attivo'] as const
type Column = (typeof PRODUCT_COLUMNS)[number]

const ALIASES: Record<Column, string[]> = {
  Codice: ['codice', 'sku', 'cod', 'codice articolo', 'articolo'],
  Nome: ['nome', 'prodotto', 'servizio', 'descrizione breve', 'titolo'],
  Categoria: ['categoria', 'reparto', 'famiglia', 'gruppo'],
  Descrizione: ['descrizione', 'dettagli', 'note'],
  Prezzo: ['prezzo', 'prezzo di vendita', 'prezzo iva esclusa', 'listino', 'importo'],
  IVA: ['iva', 'aliquota', 'aliquota iva', 'iva %'],
  'Dicitura esenzione': ['dicitura esenzione', 'esenzione', 'natura iva'],
  Unità: ['unita', 'unita di misura', 'um', 'u.m.'],
  Costo: ['costo', 'costo di acquisto', 'prezzo di acquisto'],
  Attivo: ['attivo', 'attiva', 'in vendita'],
}

export type ProductSheetRow = {
  row: number
  code: string | null
  name: string
  category: string | null
  description: string | null
  unitPriceCents: number
  vatRate: VatRate
  vatNote: string | null
  unit: string | null
  costCents: number | null
  active: boolean
}

export type ProductSheet = { rows: ProductSheetRow[]; errors: { row: number; message: string }[]; missing: Column[] }

/** Which column of the file holds each field; the first matching header wins. */
export function productColumns(headers: string[]): Partial<Record<Column, number>> {
  const found: Partial<Record<Column, number>> = {}
  const norm = headers.map(normalizeHeader)
  for (const col of PRODUCT_COLUMNS) {
    const names = [normalizeHeader(col), ...ALIASES[col]]
    const i = norm.findIndex(h => names.includes(h))
    if (i >= 0 && !Object.values(found).includes(i)) found[col] = i
  }
  return found
}

const NO = new Set(['no', 'n', 'falso', 'false', '0'])

function vatOf(raw: string): VatRate | null {
  if (!raw) return 22
  const n = Number(raw.replace('%', '').replace(',', '.').trim())
  const pct = n > 0 && n < 1 ? Math.round(n * 100) : n
  return (VAT_RATES as number[]).includes(pct) ? (pct as VatRate) : null
}

export function readProductSheet(headers: string[], rows: string[][]): ProductSheet {
  const cols = productColumns(headers)
  const missing = (['Nome', 'Prezzo'] as const).filter(c => cols[c] === undefined)
  if (missing.length > 0) return { rows: [], errors: [], missing }
  const out: ProductSheetRow[] = []
  const errors: ProductSheet['errors'] = []
  const codes = new Map<string, number>()
  rows.forEach((r, i) => {
    const row = i + 2
    const get = (c: Column) => (cols[c] === undefined ? '' : (r[cols[c]!] ?? '').trim())
    const name = get('Nome')
    const price = parseEuroToCents(get('Prezzo'))
    const vat = vatOf(get('IVA'))
    const costText = get('Costo')
    const cost = costText ? parseEuroToCents(costText) : null
    const code = get('Codice') || null
    const problems: string[] = []
    if (!name) problems.push('manca il nome')
    else if (name.length > 160) problems.push('il nome è troppo lungo')
    if (price === null) problems.push('il prezzo non è un numero, per esempio 12,50')
    if (vat === null) problems.push('l’IVA deve essere 22, 10, 5, 4 o 0')
    if (vat === 0 && !get('Dicitura esenzione')) problems.push('con IVA 0 serve la dicitura dell’esenzione')
    if (costText && cost === null) problems.push('il costo non è un numero')
    if (code && code.length > 40) problems.push('il codice è troppo lungo')
    if (code) {
      const first = codes.get(code.toLowerCase())
      if (first) problems.push(`il codice ${code} è già alla riga ${first}`)
      else codes.set(code.toLowerCase(), row)
    }
    if (problems.length > 0) return errors.push({ row, message: problems.join(', ') })
    out.push({
      row,
      code,
      name,
      category: get('Categoria').slice(0, 60) || null,
      description: get('Descrizione').slice(0, 1000) || null,
      unitPriceCents: price!,
      vatRate: vat!,
      vatNote: vat === 0 ? get('Dicitura esenzione').slice(0, 200) : null,
      unit: get('Unità').slice(0, 30) || null,
      costCents: cost,
      active: !NO.has(get('Attivo').toLowerCase()),
    })
  })
  return { rows: out, errors, missing: [] }
}
