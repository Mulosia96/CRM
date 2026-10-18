import { parsePhoneNumberFromString } from 'libphonenumber-js'

export function personName(p: { firstName: string | null; lastName: string | null }): string {
  return [p.firstName, p.lastName].filter(Boolean).join(' ')
}

/** Italian numbers shown as "345 123 4567"; foreign ones in international format. */
export function formatPhone(e164: string | null): string {
  if (!e164) return ''
  const parsed = parsePhoneNumberFromString(e164)
  if (!parsed) return e164
  return parsed.country === 'IT' ? parsed.formatNational() : parsed.formatInternational()
}

/** aaaa-mm-gg (or a Date) → gg/mm/aaaa, in the Rome time zone for timestamps. */
export function formatDate(value: string | Date | null): string {
  if (!value) return ''
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-')
    return `${d}/${m}/${y}`
  }
  return new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric' }).format(
    new Date(value),
  )
}

export function formatDateTime(value: string | Date): string {
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

/** wa.me link: digits only, without the plus. */
export function whatsappHref(e164: string): string {
  return `https://wa.me/${e164.replace(/\D/g, '')}`
}

export const SOURCE_LABEL: Record<string, string> = {
  manual: 'A mano',
  import: 'Import',
  site: 'Sito',
  form: 'Modulo',
  event: 'Evento',
  ai: 'IA',
}
