import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Lowercase, trimmed email; null when empty or clearly not an address (name@domain.tld). */
export function normalizeEmail(raw: string | null | undefined): string | null {
  const value = raw?.trim().toLowerCase()
  if (!value || !EMAIL.test(value)) return null
  return value
}

/** Phone in E.164 (+39...), so the same number written in different ways compares equal. */
export function normalizePhone(raw: string | null | undefined, defaultCountry: CountryCode = 'IT'): string | null {
  const value = raw?.trim()
  if (!value) return null
  // "0039..." is how many Italians write the international prefix.
  const withPlus = value.replace(/^00/, '+')
  const parsed = parsePhoneNumberFromString(withPlus, defaultCountry)
  return parsed?.isValid() ? parsed.number : null
}

const DMY = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/
const YMD = /^(\d{4})-(\d{1,2})-(\d{1,2})$/

/** Accepts gg/mm/aaaa, gg-mm-aaaa, gg.mm.aaaa and aaaa-mm-gg; returns aaaa-mm-gg or null if the date does not exist. */
export function parseItalianDate(raw: string): string | null {
  const value = raw.trim()
  let y: number, m: number, d: number
  const dmy = DMY.exec(value)
  const ymd = YMD.exec(value)
  if (dmy) [d, m, y] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])]
  else if (ymd) [y, m, d] = [Number(ymd[1]), Number(ymd[2]), Number(ymd[3])]
  else return null
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}
