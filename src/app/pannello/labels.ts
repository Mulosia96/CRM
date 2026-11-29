import type { AccountPlanStatus } from '@/db/schema'

export const STATUS_LABEL: Record<AccountPlanStatus, string> = {
  trialing: 'In prova',
  active: 'Attivo',
  past_due: 'Pagamento non riuscito',
  read_only: 'Sola lettura',
  cancelled: 'Disdetto',
  suspended: 'Sospeso',
}

export const date = (d: Date | null) => (d ? d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Rome' }) : '—')
export const n = (v: number) => v.toLocaleString('it-IT')
export const ofLimit = (used: number, limit: number | null) => (limit === null ? n(used) : `${n(used)} / ${n(limit)}`)
