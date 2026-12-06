import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CalendarDays, Download, List, Plus } from 'lucide-react'
import { ContractsCalendar } from '@/components/contracts/contracts-calendar'
import { ContractStateBadge } from '@/components/contracts/state-badge'
import { EmptyState } from '@/components/layout/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { withUserDb } from '@/db/client'
import { FREQUENCY_LABEL, STATE_LABEL } from '@/features/contracts/dates'
import { CONTRACT_STATES, CONTRACT_WITHIN, contractFilters, filtersQuery } from '@/features/contracts/filters'
import { contractKinds, listContracts, totalsOf } from '@/features/contracts/service'
import { can } from '@/features/members/permissions'
import { listMembers } from '@/features/members/service'
import { getAppContext } from '@/lib/context'
import { formatDate } from '@/lib/format'
import { guard } from '@/lib/guard'
import { formatEuro } from '@/lib/money'
import { romeDay } from '@/lib/rome-time'

export const metadata = { title: 'Contratti' }

const selectClass = 'h-9 rounded-lg border border-input bg-card px-2 text-sm'

export default async function ContractsPage({ searchParams }: PageProps<'/contratti'>) {
  const ctx = await getAppContext()
  if (!ctx.account.modules.contracts) notFound()
  guard(ctx, 'sales')
  const sp = await searchParams
  const f = contractFilters(sp)
  const today = romeDay(new Date())
  const calendar = sp.vista === 'calendario'
  const month = typeof sp.mese === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mese) ? sp.mese : today.slice(0, 7)
  const { rows, all, kinds } = await withUserDb(ctx.userId, async tx => ({
    rows: await listContracts(tx, ctx.account.id, f),
    all: await listContracts(tx, ctx.account.id),
    kinds: await contractKinds(tx, ctx.account.id),
  }))
  const members = await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  const email = new Map(members.map(m => [m.userId, m.email]))
  const totals = totalsOf(all)
  const canEdit = can(ctx.role, 'sales', 'edit')
  const filtered = Object.values(f).some(Boolean)

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader
        title="Contratti"
        description="Manutenzioni, assistenze, abbonamenti: il CRM ti avvisa prima che finiscano e prima dell’ultimo giorno per la disdetta."
        actions={
          <>
            {canEdit && (
              <Button size="sm" nativeButton={false} render={<Link href="/contratti/nuovo" />}>
                <Plus aria-hidden />
                Nuovo contratto
              </Button>
            )}
            {can(ctx.role, 'sales', 'export') && (
              <Button size="sm" variant="outline" nativeButton={false} render={<a href={`/contratti/excel${filtersQuery(f)}`} />}>
                <Download aria-hidden />
                Excel
              </Button>
            )}
          </>
        }
      />

      <dl className="grid gap-2 sm:grid-cols-4">
        {[
          ['Valore all’anno dei contratti attivi', formatEuro(totals.activeAnnualCents)],
          ['Contratti attivi', String(totals.activeCount)],
          ['Finiscono entro 90 giorni', String(totals.endingIn90)],
          ['Col rinnovo tacito', String(totals.tacit)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border bg-card p-3">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="text-lg font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      <nav aria-label="Vista" className="flex gap-1 text-sm">
        <Link
          href={`/contratti${filtersQuery(f)}`}
          aria-current={!calendar ? 'page' : undefined}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 ${!calendar ? 'bg-muted font-medium' : 'bg-card'}`}
        >
          <List className="size-4" aria-hidden />
          Elenco
        </Link>
        <Link
          href={`/contratti${filtersQuery(f, { vista: 'calendario' })}`}
          aria-current={calendar ? 'page' : undefined}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 ${calendar ? 'bg-muted font-medium' : 'bg-card'}`}
        >
          <CalendarDays className="size-4" aria-hidden />
          Calendario
        </Link>
      </nav>

      <form className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3" aria-label="Filtri">
        {calendar && <input type="hidden" name="vista" value="calendario" />}
        <div className="space-y-1">
          <Label htmlFor="f-cerca">Cerca</Label>
          <Input id="f-cerca" name="cerca" defaultValue={f.q ?? ''} placeholder="Titolo o cliente" className="w-48" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-stato">Stato</Label>
          <select id="f-stato" name="stato" defaultValue={f.state ?? ''} className={selectClass}>
            <option value="">Tutti</option>
            {CONTRACT_STATES.map(s => (
              <option key={s} value={s}>
                {STATE_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-tipo">Tipo</Label>
          <select id="f-tipo" name="tipo" defaultValue={f.kind ?? ''} className={selectClass}>
            <option value="">Tutti</option>
            {kinds.map(k => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-resp">Responsabile</Label>
          <select id="f-resp" name="responsabile" defaultValue={f.ownerUserId ?? ''} className={`${selectClass} max-w-56`}>
            <option value="">Tutti</option>
            {members.map(m => (
              <option key={m.userId} value={m.userId}>
                {m.email}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="f-entro">Finisce entro</Label>
          <select id="f-entro" name="entro" defaultValue={f.within ? String(f.within) : ''} className={selectClass}>
            <option value="">Qualsiasi data</option>
            {CONTRACT_WITHIN.map(d => (
              <option key={d} value={d}>
                {d} giorni
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" size="sm" variant="outline">
          Filtra
        </Button>
        {filtered && (
          <Link href={calendar ? '/contratti?vista=calendario' : '/contratti'} className="self-center text-sm underline">
            Togli i filtri
          </Link>
        )}
      </form>

      {calendar ? (
        <ContractsCalendar rows={rows} month={month} today={today} hrefFor={m => `/contratti${filtersQuery(f, { vista: 'calendario', mese: m })}`} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={filtered ? 'Nessun contratto con questi filtri' : 'Ancora nessun contratto'}
          text={
            filtered
              ? undefined
              : 'Scrivi qui i contratti con i clienti: il CRM ti avvisa prima della fine e prima dell’ultimo giorno per la disdetta. Puoi crearne uno anche da una trattativa vinta.'
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th className="p-2 font-medium">Contratto</th>
                <th className="p-2 font-medium">Cliente</th>
                <th className="p-2 font-medium">Stato</th>
                <th className="p-2 text-right font-medium">Valore</th>
                <th className="p-2 font-medium">Finisce il</th>
                <th className="p-2 font-medium">Disdetta entro</th>
                <th className="p-2 font-medium">Responsabile</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map(c => (
                <tr key={c.id}>
                  <td className="p-2">
                    <Link href={`/contratti/${c.id}`} className="font-medium hover:underline">
                      {c.title}
                    </Link>
                    <span className="block text-xs text-muted-foreground">{c.kind}</span>
                  </td>
                  <td className="p-2">{c.customer ?? '—'}</td>
                  <td className="p-2">
                    <ContractStateBadge state={c.state} />
                  </td>
                  <td className="p-2 text-right tabular-nums">
                    {formatEuro(c.valueCents)}
                    <span className="block text-xs text-muted-foreground">{FREQUENCY_LABEL[c.frequency]}</span>
                  </td>
                  <td className="p-2">{c.endsOn ? formatDate(c.endsOn) : 'Senza scadenza'}</td>
                  <td className="p-2">{c.status === 'active' && c.noticeDeadline ? formatDate(c.noticeDeadline) : '—'}</td>
                  <td className="p-2">{(c.ownerUserId && email.get(c.ownerUserId)) ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
