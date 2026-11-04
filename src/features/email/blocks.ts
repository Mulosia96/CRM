import { z } from 'zod'

/** A link a person can click: an https page, or the business site placeholder filled at sending time. */
const href = z
  .string()
  .trim()
  .refine(v => v === '{{sito}}' || /^https:\/\/\S+$/.test(v), 'Il collegamento deve iniziare con https://')
const mailLink = z
  .string()
  .trim()
  .refine(v => /^https:\/\/\S+$/.test(v), 'Il collegamento deve iniziare con https://')
/** An image: https, or one uploaded to our own Supabase Storage (http only in development). */
export function isImageUrl(v: string): boolean {
  if (/^https:\/\/\S+$/.test(v)) return true
  const storage = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '')
  return !!storage && v.startsWith(`${storage}/storage/v1/object/public/email-images/`) && !/\s/.test(v)
}
const imageUrl = z.string().trim().refine(isImageUrl, 'L’immagine deve avere un indirizzo https://')
const align = z.enum(['left', 'center', 'right'])
const id = z.string().min(1).max(64)

const text = z.object({ id, type: z.literal('text'), html: z.string().max(20_000), align })
const image = z.object({ id, type: z.literal('image'), url: imageUrl, alt: z.string().max(300), href: href.optional(), width: z.enum(['full', 'half']) })
const button = z.object({ id, type: z.literal('button'), label: z.string().min(1).max(80), href, align })

/** Blocks allowed inside the two columns. */
export const columnBlockSchema = z.discriminatedUnion('type', [text, image, button])

export const blockSchema = z.discriminatedUnion('type', [
  z.object({ id, type: z.literal('heading'), text: z.string().min(1).max(300), align }),
  text,
  image,
  button,
  z.object({ id, type: z.literal('columns'), left: z.array(columnBlockSchema).max(6), right: z.array(columnBlockSchema).max(6) }),
  z.object({ id, type: z.literal('divider') }),
  z.object({ id, type: z.literal('spacer'), size: z.enum(['s', 'm', 'l']) }),
  z.object({
    id,
    type: z.literal('social'),
    facebook: mailLink.optional(),
    instagram: mailLink.optional(),
    whatsapp: mailLink.optional(),
    website: href.optional(),
  }),
  z.object({ id, type: z.literal('logo') }),
  z.object({ id, type: z.literal('footer') }),
])

/** The content of an email as saved by the editor (design 2026-11-02 §5.1). */
export const emailSchema = z.object({
  subject: z.string().trim().min(1, 'Scrivi l’oggetto').max(150),
  preheader: z.string().max(150).optional(),
  blocks: z.array(blockSchema).max(60),
})

export type Block = z.infer<typeof blockSchema>
export type ColumnBlock = z.infer<typeof columnBlockSchema>
export type BlockType = Block['type']
export type EmailContent = z.infer<typeof emailSchema>
