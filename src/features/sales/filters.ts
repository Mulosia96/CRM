import type { DealFilters } from './deals'

const UUID = /^[0-9a-f-]{36}$/i
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** The filters of the deals pages, read from the address (?percorso=&responsabile=&entro=&cerca=). */
export function dealFilters(sp: Record<string, string | string[] | undefined>): { pipelineId: string | null; filters: DealFilters } {
  const one = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '')
  return {
    pipelineId: UUID.test(one('percorso')) ? one('percorso') : null,
    filters: {
      ownerUserId: UUID.test(one('responsabile')) ? one('responsabile') : null,
      closeBy: DATE.test(one('entro')) ? one('entro') : null,
      q: one('cerca').slice(0, 100) || null,
    },
  }
}
