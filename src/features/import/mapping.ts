import { fold } from '@/features/search/actions-registry'
import type { CustomFieldDef } from '@/features/custom-fields/validate'

export type ImportKind = 'contact' | 'company'

export type ContactTarget =
  | 'first_name'
  | 'last_name'
  | 'full_name'
  | 'email'
  | 'phone'
  | 'birth_date'
  | 'address.street'
  | 'address.city'
  | 'address.zip'
  | 'address.province'
  | 'notes'
  | 'company_name'
  | 'vat_number'
  | 'tags'
  | 'consent_email'

export type CompanyTarget =
  | 'name'
  | 'vat_number'
  | 'tax_code'
  | 'email'
  | 'phone'
  | 'website'
  | 'industry'
  | 'annual_revenue'
  | 'address.street'
  | 'address.city'
  | 'address.zip'
  | 'address.province'
  | 'notes'
  | 'tags'

export type MappingTarget = ContactTarget | CompanyTarget | `custom.${string}` | 'ignore'
export type Mapping = Record<string, MappingTarget>

export const TARGET_LABEL: Record<string, string> = {
  first_name: 'Nome',
  last_name: 'Cognome',
  full_name: 'Nome e cognome',
  email: 'Email',
  phone: 'Telefono',
  birth_date: 'Data di nascita',
  'address.street': 'Indirizzo',
  'address.city': 'Città',
  'address.zip': 'CAP',
  'address.province': 'Provincia',
  notes: 'Note',
  company_name: 'Azienda',
  vat_number: 'Partita IVA',
  tax_code: 'Codice fiscale',
  name: 'Ragione sociale',
  website: 'Sito web',
  industry: 'Settore',
  annual_revenue: 'Fatturato annuo (€)',
  tags: 'Etichette',
  consent_email: 'Consenso email promozionali (sì/no)',
  ignore: 'Non importare',
}

const COMMON: Record<string, MappingTarget> = {
  email: 'email',
  'e-mail': 'email',
  'e mail': 'email',
  mail: 'email',
  posta: 'email',
  'indirizzo email': 'email',
  telefono: 'phone',
  cellulare: 'phone',
  cell: 'phone',
  tel: 'phone',
  mobile: 'phone',
  whatsapp: 'phone',
  'numero di telefono': 'phone',
  indirizzo: 'address.street',
  via: 'address.street',
  citta: 'address.city',
  comune: 'address.city',
  cap: 'address.zip',
  provincia: 'address.province',
  prov: 'address.province',
  note: 'notes',
  etichette: 'tags',
  etichetta: 'tags',
  tag: 'tags',
  tags: 'tags',
  categoria: 'tags',
  'p.iva': 'vat_number',
  'p. iva': 'vat_number',
  piva: 'vat_number',
  'partita iva': 'vat_number',
}

const CONTACT: Record<string, MappingTarget> = {
  ...COMMON,
  nome: 'first_name',
  cognome: 'last_name',
  'nome e cognome': 'full_name',
  nominativo: 'full_name',
  'data di nascita': 'birth_date',
  compleanno: 'birth_date',
  nascita: 'birth_date',
  azienda: 'company_name',
  societa: 'company_name',
  ditta: 'company_name',
  'ragione sociale': 'company_name',
  'consenso email': 'consent_email',
  'consenso marketing': 'consent_email',
  consenso: 'consent_email',
  newsletter: 'consent_email',
}

const COMPANY: Record<string, MappingTarget> = {
  ...COMMON,
  'ragione sociale': 'name',
  fatturato: 'annual_revenue',
  'fatturato annuo': 'annual_revenue',
  'fatturato annuale': 'annual_revenue',
  azienda: 'name',
  societa: 'name',
  ditta: 'name',
  nome: 'name',
  'nome azienda': 'name',
  'codice fiscale': 'tax_code',
  cf: 'tax_code',
  'c.f.': 'tax_code',
  sito: 'website',
  'sito web': 'website',
  web: 'website',
  settore: 'industry',
}

/** Proposed target for each column, from Italian header names and the account's custom fields. */
export function suggestColumnMapping(headers: string[], defs: CustomFieldDef[], kind: ImportKind = 'contact'): Mapping {
  const synonyms = kind === 'contact' ? CONTACT : COMPANY
  const custom = new Map(defs.map(d => [fold(d.label), `custom.${d.key}` as MappingTarget]))
  const used = new Set<MappingTarget>()
  const out: Mapping = {}
  for (const h of headers) {
    const key = fold(h)
    let target: MappingTarget = custom.get(key) ?? synonyms[key] ?? 'ignore'
    // The same target twice would overwrite data: only the first column gets it.
    if (target !== 'ignore' && target !== 'tags' && used.has(target)) target = 'ignore'
    used.add(target)
    out[h] = target
  }
  return out
}

export function targetsFor(kind: ImportKind, defs: CustomFieldDef[]): { value: MappingTarget; label: string }[] {
  const base: MappingTarget[] =
    kind === 'contact'
      ? [
          'first_name',
          'last_name',
          'full_name',
          'email',
          'phone',
          'birth_date',
          'address.street',
          'address.city',
          'address.zip',
          'address.province',
          'notes',
          'company_name',
          'vat_number',
          'tags',
          'consent_email',
        ]
      : [
          'name',
          'vat_number',
          'tax_code',
          'email',
          'phone',
          'website',
          'industry',
          'annual_revenue',
          'address.street',
          'address.city',
          'address.zip',
          'address.province',
          'notes',
          'tags',
        ]
  return [
    { value: 'ignore', label: TARGET_LABEL.ignore },
    ...base.map(v => ({ value: v, label: TARGET_LABEL[v] })),
    ...defs.map(d => ({ value: `custom.${d.key}` as MappingTarget, label: `${d.label} (campo personalizzato)` })),
  ]
}
