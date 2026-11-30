import { parseVat } from '@/lib/vat'
import { validateCustomValues, type CustomFieldDef, type CustomValue } from '@/features/custom-fields/validate'
import { parseEuroToCents } from '@/lib/money'
import { normalizeEmail, normalizePhone, parseItalianDate } from '@/lib/normalize'
import type { ImportKind, Mapping } from './mapping'

type Address = { street?: string; city?: string; zip?: string; province?: string }

export type ContactData = {
  firstName: string | null
  lastName: string | null
  email: string | null
  phone: string | null
  birthDate: string | null
  address: Address
  notes: string | null
  custom: Record<string, CustomValue>
}

export type CompanyData = {
  name: string
  vatNumber: string
  vatCountry: string
  taxCode: string | null
  email: string | null
  phone: string | null
  website: string | null
  industry: string | null
  annualRevenueCents: number | null
  address: Address
  notes: string | null
  custom: Record<string, CustomValue>
}

/** One valid row; `row` is the Excel row number (header = 1). `mapped` lists the fields the file provides. */
export type ImportRow =
  | {
      kind: 'contact'
      row: number
      contact: ContactData
      companyName: string | null
      vatNumber: string | null
      tags: string[]
      /** true when the file says the person agreed to promotional emails */
      consentEmail: boolean
      mapped: string[]
    }
  | { kind: 'company'; row: number; company: CompanyData; tags: string[]; mapped: string[] }

export type RowError = { row: number; messages: string[] }
export type FileDuplicate = { rows: number[]; matchedOn: 'email' | 'phone' | 'vat_number' | 'name' }

export type Analysis = { valid: ImportRow[]; errors: RowError[]; duplicatesInFile: FileDuplicate[] }

const YES = new Set(['si', 'sì', 'x', '1', 'true', 'yes', 'ok'])
const NO = new Set(['no', '0', 'false', 'n'])

function splitTags(raw: string): string[] {
  return [...new Set(raw.split(/[,;]/).map(t => t.trim()).filter(Boolean))]
}

/** Checks every row against the mapping: normalizes values, collects errors and duplicates inside the file. */
export function analyzeRows(kind: ImportKind, headers: string[], rows: string[][], mapping: Mapping, defs: CustomFieldDef[]): Analysis {
  const valid: ImportRow[] = []
  const errors: RowError[] = []

  rows.forEach((cells, index) => {
    const rowNumber = index + 2
    const messages: string[] = []
    const values: Record<string, string> = {}
    const custom: Record<string, string> = {}
    let tags: string[] = []
    headers.forEach((h, i) => {
      const target = mapping[h]
      const v = (cells[i] ?? '').trim()
      if (!target || target === 'ignore' || v === '') return
      if (target === 'tags') tags = [...new Set([...tags, ...splitTags(v)])]
      else if (target.startsWith('custom.')) custom[target.slice('custom.'.length)] = v
      else values[target] = v
    })

    const email = values.email ? normalizeEmail(values.email) : null
    if (values.email && !email) messages.push('L’email non è valida')
    const phone = values.phone ? normalizePhone(values.phone) : null
    if (values.phone && !phone) messages.push('Il numero di telefono non è valido')
    const address: Address = {}
    if (values['address.street']) address.street = values['address.street']
    if (values['address.city']) address.city = values['address.city']
    if (values['address.zip']) address.zip = values['address.zip']
    if (values['address.province']) address.province = values['address.province'].toUpperCase()

    const checked = validateCustomValues(defs, custom)
    if (!checked.ok) {
      for (const [key, msg] of Object.entries(checked.errors)) messages.push(`${defs.find(d => d.key === key)?.label ?? key}: ${msg}`)
    }
    const customValues = checked.ok ? checked.values : {}
    const mapped = [...Object.keys(values), ...Object.keys(custom).map(k => `custom.${k}`), ...(tags.length ? ['tags'] : [])]

    if (kind === 'contact') {
      let firstName: string | null = values.first_name ?? null
      let lastName: string | null = values.last_name ?? null
      if (values.full_name && !firstName && !lastName) {
        const [first, ...rest] = values.full_name.split(/\s+/)
        firstName = first
        lastName = rest.join(' ') || null
        mapped.push('first_name', 'last_name')
      }
      const birthDate = values.birth_date ? parseItalianDate(values.birth_date) : null
      if (values.birth_date && !birthDate) messages.push('La data di nascita non è valida (gg/mm/aaaa)')
      const consentRaw = (values.consent_email ?? '').toLowerCase()
      if (consentRaw && !YES.has(consentRaw) && !NO.has(consentRaw)) messages.push('Consenso email: scrivi sì o no')
      if (!firstName && !lastName && !email && !phone && messages.length === 0) messages.push('Manca un nome, un’email o un telefono')
      if (messages.length > 0) return void errors.push({ row: rowNumber, messages })
      valid.push({
        kind: 'contact',
        row: rowNumber,
        contact: { firstName, lastName, email, phone, birthDate, address, notes: values.notes ?? null, custom: customValues },
        companyName: values.company_name ?? null,
        vatNumber: values.vat_number ? values.vat_number.replace(/\s/g, '').toUpperCase() : null,
        tags,
        consentEmail: YES.has(consentRaw),
        mapped,
      })
    } else {
      const name = values.name ?? ''
      const annualRevenueCents = values.annual_revenue ? parseEuroToCents(values.annual_revenue) : null
      if (values.annual_revenue && annualRevenueCents === null) messages.push('Il fatturato annuo non è un importo (es. 120.000)')
      if (!name && messages.length === 0) messages.push('Manca la ragione sociale')
      // The partita IVA is required for every company (tappa 10, Task 2).
      const vat = parseVat(values.vat_number ?? '')
      if (vat.problem) messages.push(vat.problem)
      if (messages.length > 0) return void errors.push({ row: rowNumber, messages })
      valid.push({
        kind: 'company',
        row: rowNumber,
        company: {
          name,
          vatNumber: vat.vat,
          vatCountry: vat.country,
          taxCode: values.tax_code ? values.tax_code.replace(/\s/g, '').toUpperCase() : null,
          email,
          phone,
          website: values.website ?? null,
          industry: values.industry ?? null,
          annualRevenueCents,
          address,
          notes: values.notes ?? null,
          custom: customValues,
        },
        tags,
        mapped,
      })
    }
  })

  return { valid, errors, duplicatesInFile: findFileDuplicates(valid) }
}

function findFileDuplicates(rows: ImportRow[]): FileDuplicate[] {
  const groups = new Map<string, { rows: number[]; matchedOn: FileDuplicate['matchedOn'] }>()
  const add = (key: string | null, matchedOn: FileDuplicate['matchedOn'], row: number) => {
    if (!key) return
    const g = groups.get(`${matchedOn}:${key}`) ?? { rows: [], matchedOn }
    if (!g.rows.includes(row)) g.rows.push(row)
    groups.set(`${matchedOn}:${key}`, g)
  }
  for (const r of rows) {
    if (r.kind === 'contact') {
      add(r.contact.email, 'email', r.row)
      add(r.contact.phone, 'phone', r.row)
    } else {
      add(r.company.vatNumber, 'vat_number', r.row)
      add(r.company.name.toLowerCase(), 'name', r.row)
    }
  }
  return [...groups.values()].filter(g => g.rows.length > 1)
}
