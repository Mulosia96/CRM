import Link from 'next/link'
import { Plus, Settings2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/layout/empty-state'
import { DealBoard } from '@/components/sales/deal-board'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { listMembers } from '@/features/members/service'
import { can } from '@/features/members/permissions'
import { listDeals, loadBoard, LOST_REASONS } from '@/features/sales/deals'
import { dealFilters } from '@/features/sales/filters'
import { listPipelines } from '@/features/sales/pipelines'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { formatEuro } from '@/lib/money'
import { cn } from '@/lib/utils'

export const metadata = { title: 'Trattative' }

const selectClass = 'h-9 rounded-lg border border-input bg-card px-2 text-sm'

export default async function DealsPage({ searchParams }: PageProps<'/trattative'>) {
  const ctx = await getAppContext()
  guard(ctx, 'sales')
  const sp = await searchParams
  const table = sp.vista === 'tabella'
  const { pipelineId, filters } = dealFilters(sp)
  const members = await listMembers({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  const data = await withUserDb(ctx.userId, async tx => {
    const pipelines = await listPipelines(tx, ctx.account.id)
    const pipeline = pipelines.find(p => p.id === pipelineId) ?? pipelines[0]
    if (!pipeline) return null
    return {
      pipelines,
      pipeline,
      board: table ? null : await loadBoard(tx, ctx.account.id, pipeline, filters),
      rows: table ? await listDeals(tx, ctx.account.id, pipeline.id, filters) : null,
    }
  })
  const canEdit = can(ctx.role, 'sales', 'edit')
  const query = (extra: Record<string, string>) => {
    const p = new URLSearchParams()
    if (data && data.pipelines.length > 1) p.set('percorso', data.pipeline.id)
    if (filters.ownerUserId) p.set('responsabile', filters.ownerUserId)
    if (filters.closeBy) p.set('entro', filters.closeBy)
    if (filters.q) p.set('cerca', filters.q)
    for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v)
    const s = p.toString()
    return s ? `?${s}` : ''
  }
  const empty = data && (data.board ? data.board.every(c => c.count === 0) : data.rows!.length === 0)
  const filtered = Boolean(filters.ownerUserId || filters.closeBy || filters.q)

  return (
    <div className="mx-auto max-w-[96rem] space-y-4 p-4 md:p-6">
      <PageHeader
        help="/guida/vendite"
        title="Trattative"
        description="Le vendite da seguire passo passo, dal primo contatto al sì."
        actions={
          <>
            {canEdit && (
              <Button
                size="sm"
                nativeButton={false}
                render={<Link href={`/trattative/nuova${data && data.pipelines.length > 1 ? `?percorso=${data.pipeline.id}` : ''}`} />}
              >
                <Plus aria-hidden />
                Nuova trattativa
              </Button>
            )}
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/trattative/preventivi" />}>
              Preventivi
            </Button>
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/trattative/impostazioni" />}>
              <Settings2 aria-hidden />
              Percorsi di vendita
            </Button>
            {table && can(ctx.role, 'sales', 'export') && (
              <Button size="sm" variant="outline" nativeButton={false} render={<a href={`/trattative/excel${query({})}`} />}>
                Scarica in Excel
              </Button>
            )}
          </>
        }
      />
      {data && (
        <form className="flex flex-wrap items-end gap-2" method="get">
          {data.pipelines.length > 1 && (
            <label className="space-y-1 text-sm">
              <span className="block text-muted-foreground">Percorso</span>
              <select name="percorso" defaultValue={data.pipeline.id} className={selectClass}>
                {data.pipelines.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="space-y-1 text-sm">
            <span className="block text-muted-foreground">Responsabile</span>
            <select name="responsabile" defaultValue={filters.ownerUserId ?? ''} className={cn(selectClass, 'max-w-56')}>
              <option value="">Tutti</option>
              {members.map(m => (
                <option key={m.userId} value={m.userId}>
                  {m.isMe ? `Io (${m.email})` : m.email}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="block text-muted-foreground">Chiusura entro</span>
            <input type="date" name="entro" defaultValue={filters.closeBy ?? ''} className={selectClass} />
          </label>
          <label className="space-y-1 text-sm">
            <span className="block text-muted-foreground">Cerca</span>
            <input type="search" name="cerca" defaultValue={filters.q ?? ''} placeholder="Titolo" className={cn(selectClass, 'w-40')} />
          </label>
          {table && <input type="hidden" name="vista" value="tabella" />}
          <Button type="submit" variant="outline" size="sm">
            Mostra
          </Button>
          <nav aria-label="Vista" className="ml-auto flex gap-1 rounded-lg border bg-card p-0.5 text-sm">
            <Link
              href={`/trattative${query({})}`}
              aria-current={!table ? 'page' : undefined}
              className={cn('rounded-md px-2 py-1', !table && 'bg-muted font-medium')}
            >
              Colonne
            </Link>
            <Link
              href={`/trattative${query({ vista: 'tabella' })}`}
              aria-current={table ? 'page' : undefined}
              className={cn('rounded-md px-2 py-1', table && 'bg-muted font-medium')}
            >
              Tabella
            </Link>
          </nav>
        </form>
      )}
      {empty && (
        <EmptyState
          title={filtered ? 'Nessuna trattativa con questi filtri' : 'Ancora nessuna trattativa'}
          text={filtered ? 'Prova a togliere un filtro.' : 'Crea la prima: un titolo, il valore e il cliente bastano.'}
        />
      )}
      {data?.board && !empty && <DealBoard columns={data.board} canEdit={canEdit} lostReasons={LOST_REASONS} />}
      {data?.rows && !empty && (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th className="p-2 font-medium">Trattativa</th>
                <th className="p-2 font-medium">Cliente</th>
                <th className="p-2 font-medium">Fase</th>
                <th className="p-2 text-right font-medium">Valore</th>
                <th className="p-2 font-medium">Chiusura prevista</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.rows.map(d => (
                <tr key={d.id}>
                  <td className="p-2">
                    <Link href={`/trattative/${d.id}`} className="font-medium hover:underline">
                      {d.title}
                    </Link>
                  </td>
                  <td className="p-2">{d.customer ?? '—'}</td>
                  <td className="p-2">{d.stageName}</td>
                  <td className="p-2 text-right tabular-nums">{formatEuro(d.valueCents)}</td>
                  <td className="p-2">{d.expectedCloseOn ? new Date(`${d.expectedCloseOn}T12:00:00`).toLocaleDateString('it-IT') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
