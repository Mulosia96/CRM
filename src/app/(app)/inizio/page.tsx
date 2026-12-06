import Link from 'next/link'
import { Tag, Upload, UserPlus } from 'lucide-react'
import { HomeKpis, homeTodo, HomeWeekly, weeklyTitle } from '@/components/dashboard/home-blocks'
import { PeriodSwitch } from '@/components/dashboard/period-switch'
import { TodayBlock } from '@/components/dashboard/today-block'
import { MyTasks } from '@/components/tasks/my-tasks'
import { LatePosts } from '@/components/social/late-posts'
import { PersonalHome } from '@/components/reports/personal-home'
import { PersonalizeButton } from '@/components/reports/home-controls'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { homeStats, PERIODS, type Period } from '@/features/home/stats'
import { can } from '@/features/members/permissions'
import { listNotifications } from '@/features/notifications/service'
import { getHome } from '@/features/reports/dashboards'
import { remindersDue } from '@/features/sales/reminders'
import { reminderItems } from '@/features/sales/reminder-view'
import { romeDay } from '@/lib/rome-time'
import { getAppContext } from '@/lib/context'
import { SOURCE_LABEL } from '@/lib/format'
import { describeStatus } from '@/features/billing/status'
import { getSubscription } from '@/features/billing/subscription'

export const metadata = { title: 'Inizio' }

function greeting(now = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat('it-IT', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Rome' }).format(now))
  return hour < 13 ? 'Buongiorno' : hour < 18 ? 'Buon pomeriggio' : 'Buonasera'
}

/** Home dashboard (design 2026-11-02 §3.1): main figures with the comparison, weekly chart, "Da fare oggi", period switch. */
export default async function HomePage({ searchParams }: PageProps<'/inizio'>) {
  const ctx = await getAppContext()
  const sp = await searchParams
  const period: Period = PERIODS.includes(sp.periodo as Period) ? (sp.periodo as Period) : '30g'
  const seesReports = can(ctx.role, 'reports', 'view')
  const today = romeDay(new Date())
  const { s, notices, home, due, subscription } = await withUserDb(ctx.userId, async tx => ({
    s: await homeStats(tx, ctx.account.id, ctx.role, period, new Date(), ctx.account.modules),
    notices: await listNotifications(tx, ctx.account.id, { unreadOnly: true, limit: 5 }),
    // The personal start page (Task 11): only who can see reports can make one.
    home: seesReports ? await getHome(tx, ctx.account.id, ctx.userId) : null,
    due: ctx.account.modules.sales ? await remindersDue(tx, ctx.account.id, ctx.userId, today) : [],
    subscription: ctx.role.owner ? await getSubscription(tx, ctx.account.id) : null,
  }))
  const reminders = reminderItems(due, { userId: ctx.userId, isOwner: ctx.role.owner }, [])
  const empty = s.contacts === 0 && s.companies === 0
  const todo = homeTodo(s, notices)
  // A quiet line during the trial for the owner; in the last days the band at the top says it louder.
  const status = subscription?.status === 'trialing' ? describeStatus(subscription) : null
  const trial =
    status && status.writable && !status.warning ? (
      <p className="text-sm text-muted-foreground">
        {status.label} ·{' '}
        <Link href="/impostazioni/abbonamento" className="font-medium text-primary underline-offset-4 hover:underline">
          Scegli un piano
        </Link>
      </p>
    ) : null

  if (home && !empty)
    return (
      <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{greeting()}</h1>
            <p className="text-muted-foreground">Ecco com’è messo il CRM di {ctx.account.name}.</p>
            {trial}
          </div>
          <PeriodSwitch current={period} basePath="/inizio" />
        </div>
        <MyTasks ctx={ctx} today={today} />
        <LatePosts ctx={ctx} />
        <PersonalHome home={home} ctx={ctx} stats={s} todo={todo} reminders={reminders} today={today} period={period} />
      </div>
    )

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{greeting()}</h1>
          <p className="text-muted-foreground">Ecco com’è messo il CRM di {ctx.account.name}.</p>
          {trial}
        </div>
        {!empty && (
          <div className="flex flex-wrap items-center gap-2">
            {seesReports && <PersonalizeButton />}
            <PeriodSwitch current={period} basePath="/inizio" />
          </div>
        )}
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
          <HomeKpis s={s} period={period} />

          <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <section className="rounded-xl border bg-card p-4">
              <h2 className="mb-3 font-semibold">{weeklyTitle(s)}</h2>
              <HomeWeekly s={s} />
            </section>
            <section className="rounded-xl border bg-card p-4">
              <h2 className="mb-1 font-semibold">Da fare oggi</h2>
              <TodayBlock reminders={reminders} today={today} todo={todo} />
            </section>
          </div>

          <MyTasks ctx={ctx} today={today} />
        <LatePosts ctx={ctx} />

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
