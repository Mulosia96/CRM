// Partita IVA (plan tappa 10, Task 2; choice 2A): required for every company, Italian or foreign.
// No 'server-only': the company form checks as you type with the same rules.

/** EU VAT numbers without the country prefix (VIES formats). Greece uses EL. */
const EU_FORMATS: Record<string, RegExp> = {
  AT: /^U\d{8}$/,
  BE: /^[01]\d{9}$/,
  BG: /^\d{9,10}$/,
  CY: /^\d{8}[A-Z]$/,
  CZ: /^\d{8,10}$/,
  DE: /^\d{9}$/,
  DK: /^\d{8}$/,
  EE: /^\d{9}$/,
  EL: /^\d{9}$/,
  ES: /^[A-Z0-9]\d{7}[A-Z0-9]$/,
  FI: /^\d{8}$/,
  FR: /^[A-HJ-NP-Z0-9]{2}\d{9}$/,
  HR: /^\d{11}$/,
  HU: /^\d{8}$/,
  IE: /^\d{7}[A-W][A-I]?$|^\d[A-Z+*]\d{5}[A-W]$/,
  IT: /^\d{11}$/,
  LT: /^(\d{9}|\d{12})$/,
  LU: /^\d{8}$/,
  LV: /^\d{11}$/,
  MT: /^\d{8}$/,
  NL: /^\d{9}B\d{2}$/,
  PL: /^\d{10}$/,
  PT: /^\d{9}$/,
  RO: /^\d{2,10}$/,
  SE: /^\d{12}$/,
  SI: /^\d{8}$/,
  SK: /^\d{10}$/,
}

/** Countries offered in the form: Italy first, then the EU, then the most common others. */
export const VAT_COUNTRIES: { code: string; name: string }[] = [
  { code: 'IT', name: 'Italia' },
  { code: 'AT', name: 'Austria' },
  { code: 'BE', name: 'Belgio' },
  { code: 'BG', name: 'Bulgaria' },
  { code: 'CY', name: 'Cipro' },
  { code: 'HR', name: 'Croazia' },
  { code: 'DK', name: 'Danimarca' },
  { code: 'EE', name: 'Estonia' },
  { code: 'FI', name: 'Finlandia' },
  { code: 'FR', name: 'Francia' },
  { code: 'DE', name: 'Germania' },
  { code: 'EL', name: 'Grecia' },
  { code: 'IE', name: 'Irlanda' },
  { code: 'LV', name: 'Lettonia' },
  { code: 'LT', name: 'Lituania' },
  { code: 'LU', name: 'Lussemburgo' },
  { code: 'MT', name: 'Malta' },
  { code: 'NL', name: 'Paesi Bassi' },
  { code: 'PL', name: 'Polonia' },
  { code: 'PT', name: 'Portogallo' },
  { code: 'CZ', name: 'Repubblica Ceca' },
  { code: 'RO', name: 'Romania' },
  { code: 'SK', name: 'Slovacchia' },
  { code: 'SI', name: 'Slovenia' },
  { code: 'ES', name: 'Spagna' },
  { code: 'SE', name: 'Svezia' },
  { code: 'HU', name: 'Ungheria' },
  { code: 'CH', name: 'Svizzera' },
  { code: 'SM', name: 'San Marino' },
  { code: 'GB', name: 'Regno Unito' },
  { code: 'US', name: 'Stati Uniti' },
  { code: 'XX', name: 'Altro Paese' },
]
const KNOWN = new Set(VAT_COUNTRIES.map(c => c.code))

export const isVatCountry = (code: string) => KNOWN.has(code)

/** Italian partita IVA: 11 digits, the last one is the check digit (Luhn-like). */
export function italianVatValid(v: string): boolean {
  if (!/^\d{11}$/.test(v) || v === '00000000000') return false
  let sum = 0
  for (let i = 0; i < 10; i++) {
    let d = Number(v[i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return (10 - (sum % 10)) % 10 === Number(v[10])
}

/** Spaces, dots and dashes out, upper case, and the country prefix taken away when it matches ("IT0123…" → "0123…"). */
export function normalizeVat(raw: string, country: string): string {
  let v = raw.replace(/[\s.\-/]/g, '').toUpperCase()
  const prefix = country === 'EL' ? ['EL', 'GR'] : [country]
  for (const p of prefix) if (v.startsWith(p) && v.length > p.length + 1 && (country !== 'IT' || /^IT\d{11}$/.test(v))) v = v.slice(p.length)
  return v
}

/** null when valid, otherwise the message to show. `v` already normalized. */
export function vatProblem(v: string, country: string): string | null {
  if (!v) return 'Scrivi la partita IVA'
  if (country === 'IT') {
    if (!/^\d{11}$/.test(v)) return 'La partita IVA italiana ha 11 cifre'
    return italianVatValid(v) ? null : 'Questa partita IVA non è valida: controlla le cifre'
  }
  const f = EU_FORMATS[country]
  if (f) return f.test(v) ? null : 'Questa partita IVA non ha il formato giusto per il Paese scelto'
  return /^[A-Z0-9]{2,20}$/.test(v) ? null : 'Scrivi la partita IVA con lettere e cifre, da 2 a 20'
}

/** The number as shown: with the country prefix for foreign companies ("DE123456789"). */
export const formatVat = (v: string | null, country: string | null) => (!v ? '' : !country || country === 'IT' ? v : `${country}${v}`)

/** A partita IVA as typed in a file: a foreign prefix ("DE123456789") gives the country, otherwise Italy. */
export function parseVat(raw: string): { vat: string; country: string; problem: string | null } {
  const compact = raw.replace(/[\s.\-/]/g, '').toUpperCase()
  const prefix = compact.slice(0, 2)
  const country = /^[A-Z]{2}/.test(compact) && prefix !== 'IT' && isVatCountry(prefix === 'GR' ? 'EL' : prefix) ? (prefix === 'GR' ? 'EL' : prefix) : 'IT'
  const vat = normalizeVat(compact, country)
  return { vat, country, problem: vatProblem(vat, country) }
}
