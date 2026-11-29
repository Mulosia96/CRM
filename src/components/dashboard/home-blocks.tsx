import { BarChart } from '@/components/dashboard/bar-chart'
import { percentChange, StatCard } from '@/components/dashboard/stat-card'
import type { TodoItem } from '@/components/dashboard/todo-list'
import type { HomeStats, KpiKey, Period, TodoKey } from '@/features/home/stats'
import type { NotificationRow } from '@/features/notifications/service'
import { romeDay } from '@/lib/rome-time'
import { formatEuro } from '@/lib/money'

// The pieces of the start page, shared by the usual page and by the personal one (tiles "kpis", "weekly", "todo").

const KPI_LABEL: Record<KpiKey, string> = {
  sales: 'Vendite',
  newContacts: 'Clienti nuovi',
  members: 'Iscritti alla fedeltà',
  consenting: 'Con consenso alle email',
  openDeals: 'Trattative aperte',
}
// Big figures in whole euros, as in the approved mockup ("4.280 €"); the orders list keeps the cents.
const WHOLE_EURO = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' })
const COMPARED: Record<Period, string> = { oggi: 'rispetto a ieri', '30g': 'sui 30 giorni prima', anno: 'sull’anno prima' }

const when = (days: number) => (days === 0 ? 'oggi' : days === 1 ? 'domani' : `tra ${days} giorni`)

const TODO_TEXT: Record<TodoKey, (n: number, t: HomeStats['todo'][number]) => Omit<TodoItem, 'key' | 'href'>> = {
  pendingOrders: n => ({ label: n === 1 ? '1 ordine da ritirare' : `${n} ordini da ritirare`, action: 'Apri' }),
  birthdaysToday: n => ({ label: n === 1 ? '1 compleanno oggi' : `${n} compleanni oggi`, action: 'Auguri' }),
  lapsed: n => ({ label: n === 1 ? '1 cliente che non torna da 60 giorni' : `${n} clienti che non tornano da 60 giorni`, action: 'Vedi' }),
  scheduledToday: (n, t) => ({ label: n === 1 ? `Campagna alle ${t.detail}` : `${n} campagne oggi, la prima alle ${t.detail}`, action: 'Vedi' }),
  occasions: (_n, t) => ({ label: `${t.detail} ${when(t.daysLeft ?? 0)}`, action: 'Prepara' }),
}

function kpiValue(k: HomeStats['kpis'][number]): string {
  return k.key === 'sales' || k.key === 'openDeals' ? WHOLE_EURO.format(Math.round(k.value / 100)) : k.value.toLocaleString('it-IT')
}

/** "Da fare oggi": the notices of today not read yet come first (the "tell a colleague" step, issues to approve). */
export function homeTodo(s: HomeStats, notices: NotificationRow[]): TodoItem[] {
  const today = romeDay(new Date())
  return [
    ...notices
      .filter(n => romeDay(n.createdAt) === today)
      .map(n => ({ key: `n-${n.id}`, label: n.body ? `${n.title}: ${n.body}` : n.title, action: 'Apri', href: n.href ?? '/inizio' })),
    ...s.todo.filter(t => t.count > 0).map(t => ({ key: t.key, href: t.href, ...TODO_TEXT[t.key](t.count, t) })),
  ]
}

/** The main figures with the comparison; four in a row when there is room (container query). */
export function HomeKpis({ s, period, className = 'grid grid-cols-2 gap-3 lg:grid-cols-4' }: { s: HomeStats; period: Period; className?: string }) {
  return (
    <section aria-label="Numeri principali" className={className}>
      {s.kpis.map(k => (
        <StatCard
          key={k.key}
          label={k.key === 'openDeals' ? `${KPI_LABEL.openDeals}: ${(k.count ?? 0).toLocaleString('it-IT')}` : KPI_LABEL[k.key]}
          value={kpiValue(k)}
          delta={{ percent: percentChange(k.value, k.previous), compared: COMPARED[period] }}
        />
      ))}
    </section>
  )
}

export const weeklyTitle = (s: HomeStats) => (s.weeklyOf === 'sales' ? 'Vendite per settimana' : 'Clienti nuovi per settimana')

export function HomeWeekly({ s }: { s: HomeStats }) {
  return <BarChart data={s.weekly} label={s.weeklyOf === 'sales' ? 'Vendite' : 'Clienti nuovi'} format={s.weeklyOf === 'sales' ? formatEuro : undefined} />
}
