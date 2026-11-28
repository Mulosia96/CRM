import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AutomationStatusBadge } from '@/components/automations/automation-status'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Panel } from '@/components/layout/panel'
import { withUserDb } from '@/db/client'
import { segmentFromReport } from '@/features/automations/actions'
import { automationReport, isPeopleKey, PERIODS, reportPeople, type PeopleKey, type Period } from '@/features/automations/report'
import { getAutomation } from '@/features/automations/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { formatEuro } from '@/lib/money'
import { guard } from '@/lib/guard'
import { cn } from '@/lib/utils'
import { SegmentFromOutcome } from '@/app/(app)/campagne/[id]/segment-from-outcome'
import { AutomationTabs } from '../tabs'

export const metadata = { title: 'Risultati dell’automazione' }

const UUID = /^[0-9a-f-]{36}$/i
const NUMBER = (n: number) => n.toLocaleString('it-IT')
const PERCENT = new Intl.NumberFormat('it-IT', { style: 'percent', maximumFractionDigits: 1 })
const PERIOD_LABEL: Record<Period, string> = { '30': 'Ultimi 30 giorni', '90': 'Ultimi 90 giorni', all: 'Da sempre' }

function Num({ href, current, n, label }: { href: string; current: boolean; n: number; label: string }) {
  return (
    <Link
      href={href}
      aria-current={current ? 'true' : undefined}
      className={cn('block rounded-lg border p-3 hover:bg-muted/50', current && 'ring-2 ring-ring')}
    >
      <span className="block text-2xl font-semibold tabular-nums">{NUMBER(n)}</span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </Link>
  )
}

/** What the automation did (design §6.7): every number opens the people behind it. */
export default async function AutomationResultsPage({ params, searchParams }: PageProps<'/automazioni/[id]/risultati'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guard(ctx, 'automations')
  const q = await searchParams
  const period: Period = PERIODS.includes(q.periodo as Period) ? (q.periodo as Period) : '30'
  const key: PeopleKey | null = typeof q.persone === 'string' && isPeopleKey(q.persone) ? q.persone : null
  const data = await withUserDb(ctx.userId, async tx => {
    const found = await getAutomation(tx, ctx.account.id, id)
    if (!found) return null
    return {
      automation: found.automation,
      report: await automationReport(tx, ctx.account.id, id, ctx.role, period),
      people: key ? await reportPeople(tx, ctx.account.id, id, key, period) : null,
    }
  })
  if (!data) notFound()
  const { automation: a, report: r, people } = data
  const href = (k: PeopleKey) => `/automazioni/${id}/risultati?periodo=${period}&persone=${encodeURIComponent(k)}`
  const labelOf = (k: PeopleKey): string => {
    const [what, emailId] = k.split(':')
    const email = r.emails.find(e => e.emailId === emailId)?.name ?? ''
    return (
      {
        entered: 'Entrate',
        inside: 'Dentro ora',
        done: 'Arrivate alla fine',
        exited: 'Uscite',
        sent: `“${email}”: inviate`,
        clicked: `“${email}”: clic`,
        unsubscribed: `“${email}”: disiscritte`,
      }[what] ?? ''
    )
  }
  const exitedTotal = r.exited.reduce((n, x) => n + x.n, 0)
  const maxWeek = Math.max(1, ...r.weeks.map(w => Math.max(w.entered, w.sent)))

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/automazioni', label: 'Tutte le automazioni' }} title={a.name} actions={<AutomationStatusBadge status={a.status} />} />
      <AutomationTabs id={id} current="risultati" />
      <nav aria-label="Periodo" className="flex flex-wrap gap-2">
        {PERIODS.map(p => (
          <Link
            key={p}
            href={`/automazioni/${id}/risultati?periodo=${p}`}
            aria-current={p === period ? 'page' : undefined}
            className={cn('rounded-full border px-3 py-1 text-sm', p === period && 'border-primary bg-primary text-primary-foreground')}
          >
            {PERIOD_LABEL[p]}
          </Link>
        ))}
      </nav>

      <Panel title="Le persone">
        <div className="grid gap-3 sm:grid-cols-4">
          <Num href={href('entered')} current={key === 'entered'} n={r.entered} label="Entrate" />
          <Num href={href('inside')} current={key === 'inside'} n={r.inside} label="Dentro ora" />
          <Num href={href('done')} current={key === 'done'} n={r.done} label="Arrivate alla fine" />
          <Num href={href('exited')} current={key === 'exited'} n={exitedTotal} label="Uscite" />
        </div>
        {r.exited.length > 0 && (
          <ul className="mt-3 text-sm text-muted-foreground">
            {r.exited.map(x => (
              <li key={x.reason}>
                {x.reason}: {NUMBER(x.n)}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Le email">
        {r.emails.length === 0 ? (
          <p className="text-sm text-muted-foreground">Questa automazione non manda email.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Email
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Inviate
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Clic
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Tasso di clic
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Disiscritte
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Non partite
                  </th>
                </tr>
              </thead>
              <tbody>
                {r.emails.map(e => (
                  <tr key={e.emailId} className="border-b last:border-0">
                    <th scope="row" className="py-2 pr-3 text-left font-medium">
                      {e.name}
                    </th>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      <Link className="underline" href={href(`sent:${e.emailId}`)}>
                        {NUMBER(e.sent)}
                      </Link>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      <Link className="underline" href={href(`clicked:${e.emailId}`)}>
                        {NUMBER(e.clicked)}
                      </Link>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{e.sent > 0 ? PERCENT.format(e.clickRate) : '–'}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      <Link className="underline" href={href(`unsubscribed:${e.emailId}`)}>
                        {NUMBER(e.unsubscribed)}
                      </Link>
                    </td>
                    <td className="py-2 text-muted-foreground">
                      {e.skipped.length === 0 ? '–' : e.skipped.map(s => `${s.reason}: ${NUMBER(s.n)}`).join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {r.sales && (
          <p className="mt-3 text-sm">
            Vendite generate: <strong>{NUMBER(r.sales.orders)}</strong> {r.sales.orders === 1 ? 'ordine' : 'ordini'} per{' '}
            <strong>{formatEuro(r.sales.totalCents)}</strong>{' '}
            <span className="text-muted-foreground">(ordini entro 7 giorni dall’ultimo clic su un’email di questa automazione)</span>
          </p>
        )}
      </Panel>

      <Panel title="Settimana per settimana">
        <table className="w-full text-sm">
          <caption className="sr-only">Persone entrate ed email inviate nelle ultime 12 settimane</caption>
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th scope="col" className="py-1 pr-3 font-medium">
                Settimana dal
              </th>
              <th scope="col" className="py-1 pr-3 font-medium">
                Entrate
              </th>
              <th scope="col" className="py-1 font-medium">
                Email inviate
              </th>
            </tr>
          </thead>
          <tbody>
            {r.weeks.map(w => (
              <tr key={w.week}>
                <th scope="row" className="py-1 pr-3 text-left font-normal tabular-nums">
                  {new Date(`${w.week}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}
                </th>
                <td className="py-1 pr-3">
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="h-2 rounded-full bg-primary" style={{ width: `${(w.entered / maxWeek) * 6}rem` }} />
                    <span className="tabular-nums">{NUMBER(w.entered)}</span>
                  </span>
                </td>
                <td className="py-1">
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="h-2 rounded-full bg-muted-foreground/60" style={{ width: `${(w.sent / maxWeek) * 6}rem` }} />
                    <span className="tabular-nums">{NUMBER(w.sent)}</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      {key && people && (
        <Panel title={labelOf(key)}>
          {people.length === 0 ? (
            <EmptyState title="Nessuno qui." text="In questo periodo nessuna persona rientra in questo numero." />
          ) : (
            <div className="space-y-3">
              <ul aria-label={labelOf(key)} className="divide-y border-y">
                {people.map(p => (
                  <li key={p.contactId} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                    <Link href={`/contatti/${p.contactId}`} className="min-w-0 flex-1 font-medium hover:underline">
                      {p.name}
                    </Link>
                    <span className="text-muted-foreground">{p.email}</span>
                  </li>
                ))}
              </ul>
              {people.length === 100 && <p className="text-sm text-muted-foreground">Mostrate le prime 100 persone: il segmento le comprende tutte.</p>}
              {can(ctx.role, 'segments', 'edit') && (
                <SegmentFromOutcome
                  key={key}
                  id={id}
                  outcome={key}
                  defaultName={`${a.name}: ${labelOf(key).toLowerCase()}`}
                  create={segmentFromReport.bind(null, id, key, period)}
                />
              )}
            </div>
          )}
        </Panel>
      )}
    </div>
  )
}
