import Link from 'next/link'
import { Tag, Upload, UserPlus } from 'lucide-react'
import { BarChart } from '@/components/dashboard/bar-chart'
import { PeriodSwitch } from '@/components/dashboard/period-switch'
import { percentChange, StatCard } from '@/components/dashboard/stat-card'
import { TodoList, type TodoItem } from '@/components/dashboard/todo-list'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { homeStats, PERIODS, type HomeStats, type KpiKey, type Period, type TodoKey } from '@/features/home/stats'
import { can } from '@/features/members/permissions'
import { listNotifications } from '@/features/notifications/service'
import { romeDay } from '@/lib/rome-time'
import { getAppContext } from '@/lib/context'
import { SOURCE_LABEL } from '@/lib/format'
import { formatEuro } from '@/lib/money'

export const metadata = { title: 'Inizio' }

const KPI_LABEL: Record<KpiKey, string> = {
  sales: 'Vendite',
  newContacts: 'Clienti nuovi',
  members: 'Iscritti alla fedeltà',
  consenting: 'Con consenso alle email',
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

function greeting(now = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat('it-IT', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Rome' }).format(now))
  return hour < 13 ? 'Buongiorno' : hour < 18 ? 'Buon pomeriggio' : 'Buonasera'
}

function kpiValue(k: HomeStats['kpis'][number]): string {
  return k.key === 'sales' ? WHOLE_EURO.format(Math.round(k.value / 100)) : k.value.toLocaleString('it-IT')
}

/** Home dashboard (design 2026-11-02 §3.1): main figures with the comparison, weekly chart, "Da fare oggi", period switch. */
export default async function HomePage({ searchParams }: PageProps<'/inizio'>) {
  const ctx = await getAppContext()
  const sp = await searchParams
  const period: Period = PERIODS.includes(sp.periodo as Period) ? (sp.periodo as Period) : '30g'
  const { s, notices } = await withUserDb(ctx.userId, async tx => ({
    s: await homeStats(tx, ctx.account.id, ctx.role, period, new Date(), ctx.account.modules),
    notices: await listNotifications(tx, ctx.account.id, { unreadOnly: true, limit: 5 }),
  }))
  const empty = s.contacts === 0 && s.companies === 0
  // The notices of today not read yet come first (the "tell a colleague" step, issues to approve).
  const today = romeDay(new Date())
  const todo: TodoItem[] = [
    ...notices
      .filter(n => romeDay(n.createdAt) === today)
      .map(n => ({ key: `n-${n.id}`, label: n.body ? `${n.title}: ${n.body}` : n.title, action: 'Apri', href: n.href ?? '/inizio' })),
    ...s.todo.filter(t => t.count > 0).map(t => ({ key: t.key, href: t.href, ...TODO_TEXT[t.key](t.count, t) })),
  ]

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{greeting()}</h1>
          <p className="text-muted-foreground">Ecco com’è messo il CRM di {ctx.account.name}.</p>
        </div>
        {!empty && <PeriodSwitch current={period} basePath="/inizio" />}
      </div>

      {empty ? (
        <section className="space-y-3 rounded-xl border border-dashed bg-card p-6">
          <h2 className="text-lg font-medium">Iniziamo: porta qui i tuoi clienti</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {can(ctx.role, 'contacts', 'edit') && (
              <>
                <Button size="lg" className="h-auto py-4" nativeButton={false} render={<Link href="/importa" />}>
                  <Upload aria-hidden />
                  Importa i tuoi clienti
                </Button>
                <Button size="lg" variant="outline" className="h-auto py-4" nativeButton={false} render={<Link href="/contatti/nuovo" />}>
                  <UserPlus aria-hidden />
                  Aggiungi un contatto
                </Button>
              </>
            )}
            {can(ctx.role, 'settings', 'view') && (
              <Button size="lg" variant="outline" className="h-auto py-4" nativeButton={false} render={<Link href="/impostazioni/etichette" />}>
                <Tag aria-hidden />
                Crea un’etichetta
              </Button>
            )}
          </div>
        </section>
      ) : (
        <>
          <section aria-label="Numeri principali" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {s.kpis.map(k => (
              <StatCard
                key={k.key}
                label={KPI_LABEL[k.key]}
                value={kpiValue(k)}
                delta={{ percent: percentChange(k.value, k.previous), compared: COMPARED[period] }}
              />
            ))}
          </section>

          <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <section className="rounded-xl border bg-card p-4">
              <h2 className="mb-3 font-semibold">{s.weeklyOf === 'sales' ? 'Vendite per settimana' : 'Clienti nuovi per settimana'}</h2>
              <BarChart data={s.weekly} label={s.weeklyOf === 'sales' ? 'Vendite' : 'Clienti nuovi'} format={s.weeklyOf === 'sales' ? formatEuro : undefined} />
            </section>
            <section className="rounded-xl border bg-card p-4">
              <h2 className="mb-1 font-semibold">Da fare oggi</h2>
              <TodoList items={todo} />
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {s.sources.length > 0 && (
              <section className="rounded-xl border bg-card p-4">
                <h2 className="mb-1 font-semibold">Da dove arrivano le persone</h2>
                <ul className="divide-y">
                  {s.sources.map(b => (
                    <li key={b.source} className="flex justify-between py-2.5 text-sm">
                      <span>{SOURCE_LABEL[b.source] ?? b.source}</span>
                      <span className="font-medium tabular-nums">{b.count.toLocaleString('it-IT')}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {can(ctx.role, 'segments', 'view') && (
              <section className="rounded-xl border bg-card p-4">
                <h2 className="mb-1 font-semibold">Segmenti</h2>
                {s.segments.length === 0 ? (
                  <p className="py-2 text-sm text-muted-foreground">
                    Nessun segmento. Crealo dai filtri sopra l’elenco dei{' '}
                    <Link href="/contatti" className="underline">
                      contatti
                    </Link>
                    .
                  </p>
                ) : (
                  <ul className="divide-y">
                    {s.segments.map(seg => (
                      <li key={seg.id}>
                        <Link href={`/segmenti/${seg.id}`} className="-mx-2 flex justify-between rounded-lg px-2 py-2.5 text-sm hover:bg-accent">
                          <span>{seg.name}</span>
                          <span className="font-medium tabular-nums">
                            {seg.count === null ? 'da correggere' : seg.count === 'hidden' ? 'non visibile' : seg.count.toLocaleString('it-IT')}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        </>
      )}
    </div>
  )
}
