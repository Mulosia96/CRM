import { z } from 'zod'
import { addressInput, emailField, phoneField } from '@/features/contacts/schema'
import { parseEuroToCents } from '@/lib/money'
import { STAGES } from '@/features/stages/stages'
import { isVatCountry, normalizeVat, vatProblem } from '@/lib/vat'

const optionalText = z
  .string()
  .nullish()
  .transform(v => {
    const t = v?.trim()
    return t ? t : null
  })

const compactUpper = optionalText.transform(v => (v ? v.replace(/\s/g, '').toUpperCase() : null))

export const companyInput = z
  .object({
    name: z.string().trim().min(1, 'Scrivi la ragione sociale'),
    /** Required (tappa 10, Task 2; choice 2A), checked for the country below. */
    vatNumber: z.string().nullish(),
    vatCountry: z
      .string()
      .nullish()
      .transform(v => (v ? v.trim().toUpperCase() : 'IT'))
      .refine(isVatCountry, 'Scegli il Paese della partita IVA'),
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
          c.addIssue({
            code: 'custom',
            message: 'Scrivi il fatturato annuo in euro, per esempio 120.000',
          })
          return z.NEVER
        }
        return cents
      }),
    notes: optionalText,
    /** Fase del lead (tappa 10); missing leaves it as it is (new companies: Lead). */
    stage: z.enum(STAGES).optional(),
    custom: z.record(z.string(), z.unknown()).optional(),
  })
  .transform((c, ctx) => {
    const vat = normalizeVat(c.vatNumber ?? '', c.vatCountry)
    const problem = vatProblem(vat, c.vatCountry)
    if (problem) {
      ctx.addIssue({ code: 'custom', path: ['vatNumber'], message: problem })
      return z.NEVER
    }
    return { ...c, vatNumber: vat }
  })

export type CompanyInput = z.input<typeof companyInput>
