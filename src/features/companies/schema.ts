import { z } from 'zod'
import { addressInput, emailField, phoneField } from '@/features/contacts/schema'
import { parseEuroToCents } from '@/lib/money'

const optionalText = z
  .string()
  .nullish()
  .transform(v => {
    const t = v?.trim()
    return t ? t : null
  })

const compactUpper = optionalText.transform(v => (v ? v.replace(/\s/g, '').toUpperCase() : null))

export const companyInput = z.object({
  name: z.string().trim().min(1, 'Scrivi la ragione sociale'),
  vatNumber: compactUpper,
  taxCode: compactUpper,
  address: addressInput.optional().transform(a => a ?? {}),
  website: optionalText,
  phone: phoneField,
  email: emailField,
  industry: optionalText,
  /** "Fatturato annuo" in euro, as typed ("120.000", "1.234,56"); empty clears it, missing leaves it as it is. */
  annualRevenue: z
    .union([z.string(), z.number()])
    .nullish()
    .transform((v, c) => {
      if (v === undefined) return undefined
      if (v === null || (typeof v === 'string' && !v.trim())) return null
      const cents = parseEuroToCents(v)
      if (cents === null) {
        c.addIssue({ code: 'custom', message: 'Scrivi il fatturato annuo in euro, per esempio 120.000' })
        return z.NEVER
      }
      return cents
    }),
  notes: optionalText,
  custom: z.record(z.string(), z.unknown()).optional(),
})

export type CompanyInput = z.input<typeof companyInput>
