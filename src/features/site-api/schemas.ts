import { z } from 'zod'
import { validBirthday } from '@/features/loyalty/rules'
import { normalizeEmail, normalizePhone } from '@/lib/normalize'

// Bodies sent by connected sites. Texts are trimmed and cut to 200 characters: a site
// sending something longer is not refused for that.
const text = z
  .string()
  .trim()
  .transform(v => v.slice(0, 200) || undefined)
  .optional()

const email = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return undefined
    const n = normalizeEmail(v)
    if (!n) ctx.addIssue({ code: 'custom', message: 'L’email non è valida' })
    return n ?? undefined
  })

const phone = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return undefined
    const n = normalizePhone(v)
    if (!n) ctx.addIssue({ code: 'custom', message: 'Il numero di telefono non è valido' })
    return n ?? undefined
  })

export const sitePerson = z.object({ email, phone, firstName: text, lastName: text, name: text })
export type SitePerson = z.input<typeof sitePerson>
export type CleanPerson = z.output<typeof sitePerson>

/** A person the site sends must be recognisable: email or phone. */
export const identifiedPerson = sitePerson.refine(p => p.email || p.phone, { message: 'Serve l’email o il telefono della persona' })

export const birthday = z
  .object({ day: z.number().int(), month: z.number().int() })
  .refine(b => validBirthday(b.day, b.month), { message: 'La data del compleanno non esiste' })

const consentText = z.string().trim().max(2000)

export const upsertContactBody = sitePerson
  .extend({
    consents: z.object({ email_marketing: z.boolean().optional(), loyalty_profiling: z.boolean().optional() }).optional(),
    consentText: consentText.optional(),
  })
  .refine(p => p.email || p.phone, { message: 'Serve l’email o il telefono della persona' })

export const loyaltyQuery = z.object({ email, phone }).refine(q => q.email || q.phone, { message: 'Indica il telefono o l’email' })

export const enrollBody = sitePerson
  .extend({ birthday: birthday.optional(), consentText: consentText.min(1, 'Serve il testo del consenso che la persona ha accettato') })
  .refine(p => p.email || p.phone, { message: 'Serve l’email o il telefono della persona' })

export const birthdayBody = z
  .object({ email, phone, birthday })
  .refine(q => q.email || q.phone, { message: 'Indica il telefono o l’email' })

export const siteOrderBody = z.object({
  externalId: z.string().trim().min(1, 'Manca il numero dell’ordine (externalId)').max(100, 'Il numero dell’ordine è troppo lungo'),
  person: identifiedPerson,
  orderedAt: z.iso.datetime({ offset: true, message: 'La data dell’ordine non è valida' }).optional(),
  status: z.enum(['pending', 'completed']).optional(),
  lines: z
    .array(
      z.object({
        name: z
          .string()
          .trim()
          .min(1, 'Ogni riga ha bisogno di un nome')
          .transform(v => v.slice(0, 200)),
        quantity: z.number().int().min(1, 'La quantità va da 1 a 999').max(999, 'La quantità va da 1 a 999'),
        unitPriceCents: z.number().int().min(0, 'Il prezzo va da 0 a 1.000.000 centesimi').max(1_000_000, 'Il prezzo va da 0 a 1.000.000 centesimi'),
      }),
    )
    .min(1, 'L’ordine ha bisogno di almeno una riga')
    .max(100, 'Al massimo 100 righe per ordine'),
  notes: z.string().trim().max(1000).optional(),
  loyalty: z
    .object({
      join: z.boolean().optional(),
      rewardId: z.uuid({ message: 'Il premio non esiste' }).optional(),
      birthdayGift: z.boolean().optional(),
      birthday: birthday.optional(),
      consentText: consentText.optional(),
    })
    .refine(l => !l.join || l.consentText, { message: 'Per iscrivere la persona serve il testo del consenso' })
    .optional(),
})

export const updateOrderBody = z.object({ status: z.enum(['completed', 'cancelled'], { message: 'Lo stato può essere completed o cancelled' }) })

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Richiesta non valida'
}
