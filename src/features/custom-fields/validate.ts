import { parseItalianDate } from '@/lib/normalize'

export type CustomFieldType = 'text' | 'number' | 'date' | 'select' | 'boolean'
export type CustomFieldDef = { key: string; label: string; type: CustomFieldType; options: string[] }
export type CustomValue = string | number | boolean | null

export const FIELD_TYPE_LABEL: Record<CustomFieldType, string> = {
  text: 'Testo',
  number: 'Numero',
  date: 'Data',
  select: 'Scelta da elenco',
  boolean: 'Sì / no',
}

/** "Città di nascita" → "citta_di_nascita": stable key stored in the `custom` column. */
export function fieldKeyFromLabel(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

const TRUE_WORDS = new Set(['true', 'sì', 'si', 'yes', '1', 'x', 'vero'])
const FALSE_WORDS = new Set(['false', 'no', '0', 'falso'])

function coerce(def: CustomFieldDef, raw: unknown): { value: CustomValue } | { error: string } {
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) return { value: null }
  switch (def.type) {
    case 'text':
      return { value: String(raw).trim() }
    case 'number': {
      if (typeof raw === 'number') return Number.isFinite(raw) ? { value: raw } : { error: 'Non è un numero' }
      // "1.234,5" (Italian) or "12.5": with a comma, dots are thousand separators.
      const s = String(raw).trim()
      const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
      return Number.isFinite(n) ? { value: n } : { error: 'Non è un numero' }
    }
    case 'date': {
      const d = parseItalianDate(String(raw))
      return d ? { value: d } : { error: 'Data non valida (gg/mm/aaaa)' }
    }
    case 'select': {
      const v = String(raw).trim()
      return def.options.includes(v) ? { value: v } : { error: `Scegli una delle opzioni: ${def.options.join(', ')}` }
    }
    case 'boolean': {
      if (typeof raw === 'boolean') return { value: raw }
      const w = String(raw).trim().toLowerCase()
      if (TRUE_WORDS.has(w)) return { value: true }
      if (FALSE_WORDS.has(w)) return { value: false }
      return { error: 'Scrivi sì o no' }
    }
  }
}

export function validateCustomValues(
  defs: CustomFieldDef[],
  values: Record<string, unknown>,
): { ok: true; values: Record<string, CustomValue> } | { ok: false; errors: Record<string, string> } {
  const byKey = new Map(defs.map(d => [d.key, d]))
  const out: Record<string, CustomValue> = {}
  const errors: Record<string, string> = {}
  for (const [key, raw] of Object.entries(values)) {
    const def = byKey.get(key)
    if (!def) {
      errors[key] = 'Campo sconosciuto'
      continue
    }
    const r = coerce(def, raw)
    if ('error' in r) errors[key] = r.error
    else out[key] = r.value
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, values: out }
}
