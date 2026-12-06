import type { ContractState } from './dates'
import { STATE_LABEL } from './dates'
import type { ContractFilters } from './service'

const STATES = Object.keys(STATE_LABEL) as ContractState[]
const WITHIN = [30, 60, 90] as const
const UUID = /^[0-9a-f-]{36}$/i
const str = (v: unknown) => (typeof v === 'string' ? v : Array.isArray(v) && typeof v[0] === 'string' ? v[0] : '')

/** The filters of /contratti from the address (?stato=&tipo=&responsabile=&entro=&cerca=), shared with the Excel file. */
export function contractFilters(sp: Record<string, unknown>): ContractFilters {
  const state = str(sp.stato)
  const within = Number(str(sp.entro))
  const owner = str(sp.responsabile)
  return {
    state: (STATES as string[]).includes(state) ? (state as ContractState) : null,
    kind: str(sp.tipo).trim().slice(0, 40) || null,
    ownerUserId: UUID.test(owner) ? owner : null,
    within: (WITHIN as readonly number[]).includes(within) ? within : null,
    q: str(sp.cerca).trim().slice(0, 100) || null,
  }
}

/** The same filters back to an address, leaving out the empty ones. */
export function filtersQuery(f: ContractFilters, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams()
  if (f.state) p.set('stato', f.state)
  if (f.kind) p.set('tipo', f.kind)
  if (f.ownerUserId) p.set('responsabile', f.ownerUserId)
  if (f.within) p.set('entro', String(f.within))
  if (f.q) p.set('cerca', f.q)
  for (const [k, v] of Object.entries(extra)) p.set(k, v)
  const s = p.toString()
  return s ? `?${s}` : ''
}

export { STATES as CONTRACT_STATES, WITHIN as CONTRACT_WITHIN }
