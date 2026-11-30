import { z } from 'zod'
import { STAGES } from '@/features/stages/stages'
import { normalizeEmail, normalizePhone, parseItalianDate } from '@/lib/normalize'

const optionalText = z
  .string()
  .nullish()
  .transform(v => {
    const t = v?.trim()
    return t ? t : null
  })

export const addressInput = z
  .object({
    street: optionalText,
    city: optionalText,
    zip: optionalText,
    province: optionalText,
    country: optionalText,
  })
  .partial()
  .transform(a => Object.fromEntries(Object.entries(a).filter(([, v]) => v)) as Record<string, string>)

export const emailField = optionalText.superRefine((v, c) => {
  if (v && !normalizeEmail(v)) c.addIssue({ code: 'custom', message: 'L’email non è valida' })
}).transform(v => normalizeEmail(v))

export const phoneField = optionalText.superRefine((v, c) => {
  if (v && !normalizePhone(v)) c.addIssue({ code: 'custom', message: 'Il numero di telefono non è valido' })
}).transform(v => normalizePhone(v))

export const contactInput = z
  .object({
    firstName: optionalText,
    lastName: optionalText,
    email: emailField,
    phone: phoneField,
    birthDate: optionalText.superRefine((v, c) => {
      if (v && !parseItalianDate(v)) c.addIssue({ code: 'custom', message: 'La data di nascita non è valida (gg/mm/aaaa)' })
    }).transform(v => (v ? parseItalianDate(v) : null)),
    address: addressInput.optional().transform(a => a ?? {}),
    notes: optionalText,
    /** Fase del lead (tappa 10); missing leaves it as it is (new contacts: Lead). */
    stage: z.enum(STAGES).optional(),
    custom: z.record(z.string(), z.unknown()).optional(),
    /** New contacts only: consent to promotional emails, with how it was collected. */
    consentEmail: z.object({ source: z.string().trim().min(1) }).optional(),
    force: z.boolean().optional(),
  })
  .refine(c => c.firstName || c.lastName || c.email || c.phone, { message: 'Scrivi almeno nome, cognome, email o telefono' })

export type ContactInput = z.input<typeof contactInput>
export type ContactData = z.output<typeof contactInput>
