import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { TaskBoard, TaskForm, TaskList } from '@/components/tasks/tasks'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { listMembers } from '@/features/members/service'
import { getTask, listTasks, myTaskNumbers, type TaskWhen, type TaskWho } from '@/features/tasks/service'
import { taskItems } from '@/features/tasks/view'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { romeDay } from '@/lib/rome-time'
import { cn } from '@/lib/utils'

export const metadata = { title: 'Attività' }

const WHO: { key: TaskWho; label: string }[] = [
  { key: 'mine', label: 'Mie' },
  { key: 'all', label: 'Di tutti' },
  { key: 'nobody', label: 'Di nessuno' },
]
const WHEN: { key: TaskWhen; label: string }[] = [
  { key: 'any', label: 'Sempre' },
  { key: 'late', label: 'Scadute' },
  { key: 'today', label: 'Di oggi' },
  { key: 'week', label: 'Della settimana' },
]
const UUID = /^[0-9a-f-]{36}$/i

const pill = (on: boolean) => cn('rounded-md border px-2 py-1', on ? 'bg-muted font-medium' : 'bg-card')

export default async function TasksPage({ searchParams }: PageProps<'/attivita'>) {
  const ctx = await getAppContext()
  guard(ctx, 'tasks')
  const sp = await searchParams
  const who = WHO.find(w => w.key === sp.chi)?.key ?? 'mine'
  const when = WHEN.find(w => w.key === sp.quando)?.key ?? 'any'
  const board = sp.vista === 'colonne'
  const done = !board && sp.stato === 'fatte'
  const open = typeof sp.apri === 'string' && UUID.test(sp.apri) ? sp.apri : null
  const today = romeDay(new Date())
  const filters = { who, when, status: board ? ('all' as const) : done ? ('done' as const) : ('open' as const) }
  const [rows, opened, members, mine] = await Promise.all([
    withUserDb(ctx.userId, tx => listTasks(tx, ctx.account.id, ctx.userId, filters, board ? 500 : 300)),
    open ? withUserDb(ctx.userId, tx => getTask(tx, ctx.account.id, open)) : Promise.resolve(null),
    listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }),
    withUserDb(ctx.userId, tx => myTaskNumbers(tx, ctx.account.id, ctx.userId)),
  ])
  const n = (k: number, one: string, many: string) => (k === 1 ? `1 ${one}` : `${k.toLocaleString('it-IT')} ${many}`)
  const people = members.map(m => ({ userId: m.userId, email: m.email }))
  const items = taskItems(rows, ctx, people)
  const href = (change: Record<string, string | null>) => {
    const q = new URLSearchParams()
    const next = { chi: who === 'mine' ? null : who, quando: when === 'any' ? null : when, vista: board ? 'colonne' : null, stato: done ? 'fatte' : null, ...change }
    for (const [k, v] of Object.entries(next)) if (v) q.set(k, v)
    return q.size ? `/attivita?${q}` : '/attivita'
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        help="/guida/attivita"
        title="Attività"
        description="Il lavoro del team: chi fa cosa, entro quando. I promemoria personali restano in Promemoria."
      />
      <p className="text-sm text-muted-foreground">
        I tuoi numeri: {n(mine.open, 'da fare', 'da fare')}, {n(mine.late, 'in ritardo', 'in ritardo')}, {n(mine.doneWeek, 'fatta', 'fatte')} negli ultimi 7 giorni.
        {can(ctx.role, 'reports', 'view') && (
          <>
            {' '}
            <Link href="/report/pronti/attivita" className="text-primary underline underline-offset-4">
              I numeri del team
            </Link>
          </>
        )}
      </p>
      {opened && (
        <Panel title="L’attività dell’avviso">
          <TaskList items={taskItems([opened], ctx, people)} today={today} members={people} meId={ctx.userId} />
        </Panel>
      )}
      {can(ctx.role, 'tasks', 'edit') && (
        <details className="group">
          <summary className="cursor-pointer text-sm font-medium text-primary">Nuova attività</summary>
          <div className="mt-2">
            <TaskForm members={people} meId={ctx.userId} today={today} />
          </div>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <nav aria-label="Di chi" className="flex flex-wrap gap-1">
          {WHO.map(w => (
            <Link key={w.key} href={href({ chi: w.key === 'mine' ? null : w.key })} aria-current={w.key === who ? 'page' : undefined} className={pill(w.key === who)}>
              {w.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Quando" className="flex flex-wrap gap-1">
          {WHEN.map(w => (
            <Link key={w.key} href={href({ quando: w.key === 'any' ? null : w.key })} aria-current={w.key === when ? 'page' : undefined} className={pill(w.key === when)}>
              {w.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Vista" className="flex flex-wrap gap-1 md:ms-auto">
          <Link href={href({ vista: null, stato: null })} aria-current={!board && !done ? 'page' : undefined} className={pill(!board && !done)}>
            Elenco
          </Link>
          <Link href={href({ vista: 'colonne', stato: null })} aria-current={board ? 'page' : undefined} className={pill(board)}>
            Colonne
          </Link>
          <Link href={href({ vista: null, stato: 'fatte' })} aria-current={done ? 'page' : undefined} className={pill(done)}>
            Fatte
          </Link>
        </nav>
      </div>
      {board ? (
        <TaskBoard items={items} today={today} />
      ) : (
        <div className="rounded-xl border bg-card px-3">
          <TaskList
            items={items}
            today={today}
            members={people}
            meId={ctx.userId}
            empty={done ? 'Ancora nessuna attività fatta.' : who === 'mine' ? 'Niente da fare per te con questi filtri.' : 'Nessuna attività con questi filtri.'}
          />
        </div>
      )}
    </div>
  )
}
