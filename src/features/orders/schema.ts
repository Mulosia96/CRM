import { z } from 'zod'

export const CHANNELS = ['banco', 'sito', 'telefono', 'altro'] as const

export const CHANNEL_LABEL: Record<(typeof CHANNELS)[number], string> = {
  banco: 'Al banco',
  sito: 'Dal sito',
  telefono: 'Al telefono',
  altro: 'Altro',
}

export const ORDER_STATUS_LABEL = { pending: 'Da ritirare', completed: 'Completato', cancelled: 'Annullato' } as const

export const orderLineInput = z.object({
  /** The product of the catalogue (tappa 10, Task 4); the name and price stay as written in the order. */
  productId: z.string().uuid().nullish(),
  name: z.string().trim().min(1, 'Ogni riga ha bisogno di un nome').max(200),
  quantity: z.number().int().min(1, 'La quantità deve essere almeno 1').max(999),
  unitPriceCents: z.number().int().min(0, 'Il prezzo non può essere negativo').max(1_000_000),
  isReward: z.boolean().optional(),
})

export const orderInput = z
  .object({
    contactId: z.string().uuid().optional(),
    companyId: z.string().uuid().optional(),
    channel: z.enum(CHANNELS),
    orderedAt: z.date().optional(),
    totalCents: z.number().int().min(0, 'L’importo non può essere negativo').max(100_000_000).optional(),
    lines: z.array(orderLineInput).max(100).optional(),
    notes: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .transform(v => v || null),
  })
  .refine(o => (o.lines && o.lines.length > 0) || o.totalCents !== undefined, { message: 'Indica l’importo o almeno una riga' })

export type OrderInput = z.input<typeof orderInput>
