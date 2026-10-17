import { z } from 'zod'
import { addressInput, emailField, phoneField } from '@/features/contacts/schema'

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
  notes: optionalText,
  custom: z.record(z.string(), z.unknown()).optional(),
})

export type CompanyInput = z.input<typeof companyInput>
