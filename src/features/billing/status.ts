import type { BillingPeriod, PlanKey, PlanLimits, AccountPlanStatus } from '@/db/schema'
import { romeDay } from '@/lib/rome-time'

export type SubscriptionView = {
  planKey: PlanKey
  planName: string
  period: BillingPeriod
  status: AccountPlanStatus
  trialEndsAt: Date | null
  currentPeriodEnd: Date | null
  cancelAt: Date | null
  deleteAfter: Date | null
  freeUntil: Date | null
  limits: PlanLimits
}

export type StatusSummary = {
  /** The account may change its data (same rule as public.account_writable). */
  writable: boolean
  /** "Prova gratuita: mancano 9 giorni", "Sola lettura"… */
  label: string
  /** Shown in the band on top of every page; null when nothing needs saying. */
  warning: string | null
  /** Days left of the trial, counting today (only while trialing). */
  trialDaysLeft: number | null
}

const day = (d: Date) => new Date(`${romeDay(d)}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })

/** Whole Rome days from today to the day before `end` (the trial ends at the start of that day). */
function daysLeft(end: Date, now: Date): number {
  const a = Date.parse(`${romeDay(now)}T00:00:00Z`)
  const b = Date.parse(`${romeDay(new Date(end.getTime() - 1))}T00:00:00Z`)
  return Math.max(0, Math.round((b - a) / 86_400_000) + 1)
}

export function writable(s: Pick<SubscriptionView, 'status' | 'freeUntil' | 'trialEndsAt'>, now = new Date()): boolean {
  if (s.status === 'suspended') return false
  if (s.freeUntil && s.freeUntil > now) return true
  if (s.status === 'active' || s.status === 'past_due') return true
  return s.status === 'trialing' && !!s.trialEndsAt && s.trialEndsAt > now
}

/** The state of the subscription in words, for the owner and for the band on top of the pages. */
export function describeStatus(s: SubscriptionView, now = new Date()): StatusSummary {
  const ok = writable(s, now)
  const free = s.freeUntil && s.freeUntil > now
  if (s.status === 'suspended')
    return { writable: false, label: 'Sospeso', warning: 'L’account è sospeso: puoi vedere ed esportare i dati. Scrivi all’assistenza.', trialDaysLeft: null }
  if (free && s.status !== 'trialing') {
    const forever = s.freeUntil!.getUTCFullYear() >= 2090
    return {
      writable: true,
      label: forever ? `Piano ${s.planName} offerto` : `Piano ${s.planName} offerto fino al ${day(s.freeUntil!)}`,
      warning: null,
      trialDaysLeft: null,
    }
  }
  switch (s.status) {
    case 'trialing': {
      if (!ok)
        return {
          writable: false,
          label: 'Prova finita',
          warning: 'La prova gratuita è finita: il CRM è in sola lettura. Per tornare a lavorare scegli un piano.',
          trialDaysLeft: 0,
        }
      const n = daysLeft(s.trialEndsAt!, now)
      return {
        writable: true,
        label: n === 1 ? 'Prova gratuita: ultimo giorno' : `Prova gratuita: mancano ${n} giorni`,
        warning: n <= 3 ? `La prova gratuita finisce ${n === 1 ? 'oggi' : `tra ${n} giorni`}: scegli un piano per non passare in sola lettura.` : null,
        trialDaysLeft: n,
      }
    }
    case 'active':
      return {
        writable: true,
        label: s.cancelAt
          ? `Piano ${s.planName}, disdetto: resta attivo fino al ${day(s.cancelAt)}`
          : `Piano ${s.planName}, ${s.period === 'year' ? 'annuale' : 'mensile'}`,
        warning: s.cancelAt ? `Abbonamento disdetto: resta attivo fino al ${day(s.cancelAt)}.` : null,
        trialDaysLeft: null,
      }
    case 'past_due':
      return {
        writable: true,
        label: `Piano ${s.planName}: pagamento non riuscito`,
        warning: 'L’ultimo pagamento non è riuscito: controlla il modo di pagamento per non passare in sola lettura.',
        trialDaysLeft: null,
      }
    case 'read_only':
      return {
        writable: false,
        label: 'Sola lettura',
        warning: 'Il CRM è in sola lettura: puoi vedere ed esportare tutto. Per tornare a lavorare scegli un piano.',
        trialDaysLeft: null,
      }
    case 'cancelled':
      return {
        writable: false,
        label: 'Abbonamento finito',
        warning: s.deleteAfter
          ? `L’abbonamento è finito: i dati si cancellano il ${day(s.deleteAfter)}. Scarica tutto adesso o scegli un piano.`
          : 'L’abbonamento è finito: il CRM è in sola lettura.',
        trialDaysLeft: null,
      }
  }
}

/** Limits that count: those of the plan, with the custom ones given by Simone on top. */
export function effectiveLimits(plan: PlanLimits, custom: Partial<PlanLimits> | null | undefined): PlanLimits {
  return { ...plan, ...(custom ?? {}) }
}
