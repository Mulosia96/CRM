import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { MorningSwitch } from '@/components/sales/morning-switch'
import { ReminderForm, ReminderList } from '@/components/sales/reminders'
import { withUserDb } from '@/db/client'
import { listMembers } from '@/features/members/service'
import { getPreferences } from '@/features/preferences/service'
import { listReminders, type ReminderView } from '@/features/sales/reminders'
import { reminderItems } from '@/features/sales/reminder-view'
import { getAppContext } from '@/lib/context'
import { romeDay } from '@/lib/rome-time'
import { cn } from '@/lib/utils'

export const metadata = { title: 'Promemoria' }

const VIEWS: { key: ReminderView; label: string }[] = [
  { key: 'mine', label: 'I miei' },
  { key: 'all', label: 'Tutti quelli che vedo' },
  { key: 'done', label: 'Fatti' },
]

export default async function RemindersPage({ searchParams }: PageProps<'/promemoria'>) {
  const ctx = await getAppContext()
  if (!ctx.account.modules.sales) notFound()
  const sp = await searchParams
  const view = VIEWS.find(v => v.key === sp.vista)?.key ?? 'mine'
  const today = romeDay(new Date())
  const [rows, members, prefs] = await Promise.all([
    withUserDb(ctx.userId, tx => listReminders(tx, ctx.account.id, ctx.userId, { view })),
    listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }),
    withUserDb(ctx.userId, tx => getPreferences(tx, ctx.userId)),
  ])
  const items = reminderItems(rows, { userId: ctx.userId, isOwner: ctx.role.owner }, members)

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <PageHeader
        help="/guida/vendite"
        title="Promemoria"
        description="Le cose da fare in un giorno: chiamare, mandare un preventivo, ripassare. Quelle di oggi sono anche in Inizio."
      />
      <ReminderForm members={members} meId={ctx.userId} today={today} />
      <nav aria-label="Quali promemoria" className="flex flex-wrap gap-1 text-sm">
        {VIEWS.map(v => (
          <Link
            key={v.key}
            href={v.key === 'mine' ? '/promemoria' : `/promemoria?vista=${v.key}`}
            aria-current={v.key === view ? 'page' : undefined}
            className={cn('rounded-md border px-2 py-1', v.key === view ? 'bg-muted font-medium' : 'bg-card')}
          >
            {v.label}
          </Link>
        ))}
      </nav>
      <div className="rounded-xl border bg-card px-3">
        <ReminderList items={items} today={today} empty={view === 'done' ? 'Ancora nessun promemoria fatto.' : 'Niente da fare: aggiungine uno qui sopra.'} />
      </div>
      <MorningSwitch initial={prefs.morningEmail} />
    </div>
  )
}
