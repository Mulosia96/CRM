import { guard } from '@/lib/guard'
import Link from 'next/link'
import { ListPage } from '@/components/app-shell/list-page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Pagination } from '@/components/data-table/list-controls'
import { withUserDb } from '@/db/client'
import type { OrderChannel, OrderStatus } from '@/db/schema'
import { CHANNEL_LABEL, CHANNELS, ORDER_STATUS_LABEL } from '@/features/orders/schema'
import { ORDER_PERIODS, orderPeriod, type OrderPeriod } from '@/features/orders/periods'
import { listOrders } from '@/features/orders/service'
import { can } from '@/features/members/permissions'
import { getAppContext } from '@/lib/context'
import { formatDateTime } from '@/lib/format'
import { formatEuro } from '@/lib/money'

export const metadata = { title: 'Ordini' }

const PAGE_SIZE = 50

const selectClass = 'h-9 rounded-lg border border-input bg-card px-2 text-sm'

function pick<T extends string>(value: string | string[] | undefined, allowed: readonly T[]): T | undefined {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : undefined
}

export default async function OrdersPage({ searchParams }: PageProps<'/ordini'>) {
  const ctx = await getAppContext()
  guard(ctx, 'orders')
  const sp = await searchParams
  const status = pick<OrderStatus>(sp.stato, ['pending', 'completed', 'cancelled'])
  const channel = pick<OrderChannel>(sp.canale, CHANNELS)
  const period = pick(sp.periodo, Object.keys(ORDER_PERIODS) as OrderPeriod[]) ?? 'mese'
  const page = Math.max(1, Number(sp.pagina) || 1)
  const { from, to } = orderPeriod(period)
  const data = await withUserDb(ctx.userId, tx => listOrders(tx, ctx.account.id, { status, channel, from, to, page, pageSize: PAGE_SIZE }))
  const sumLabel = !status || status === 'completed' ? 'Totale completati' : `Totale ${ORDER_STATUS_LABEL[status].toLowerCase()}`

  return (
    <ListPage
      help="/guida/contatti#ordini"
      title="Ordini"
      description="Gli acquisti dei clienti, dal banco o dal sito."
      newHref={can(ctx.role, 'orders', 'edit') ? '/ordini/nuovo' : undefined}
      canExport={can(ctx.role, 'orders', 'export')}
      filters={
        <form className="flex flex-wrap items-end gap-2" method="get">
          <label className="space-y-1 text-sm">
            <span className="block text-muted-foreground">Periodo</span>
            <select name="periodo" defaultValue={period} className={selectClass}>
              {Object.entries(ORDER_PERIODS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="block text-muted-foreground">Stato</span>
            <select name="stato" defaultValue={status ?? ''} className={selectClass}>
              <option value="">Tutti</option>
              {Object.entries(ORDER_STATUS_LABEL).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="block text-muted-foreground">Canale</span>
            <select name="canale" defaultValue={channel ?? ''} className={selectClass}>
              <option value="">Tutti</option>
              {CHANNELS.map(c => (
                <option key={c} value={c}>
                  {CHANNEL_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="outline" size="sm">
            Mostra
          </Button>
        </form>
      }
    >
      <p className="rounded-lg border bg-card p-3 text-sm">
        {sumLabel} nel periodo: <strong>{formatEuro(data.sumCents)}</strong>
      </p>

      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {data.rows.length === 0 && <li className="p-4 text-sm text-muted-foreground">Nessun ordine in questo periodo.</li>}
        {data.rows.map(o => (
          <li key={o.id}>
            <Link href={`/ordini/${o.id}`} className="flex items-center justify-between gap-3 p-3 hover:bg-muted/50">
              <span className="min-w-0">
                <span className="block truncate font-medium">{o.customer ?? 'Cliente non indicato'}</span>
                <span className="block text-sm text-muted-foreground">
                  {formatDateTime(o.orderedAt)} · {CHANNEL_LABEL[o.channel]}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {o.status !== 'completed' && <Badge variant={o.status === 'cancelled' ? 'destructive' : 'secondary'}>{ORDER_STATUS_LABEL[o.status]}</Badge>}
                <span className={o.status === 'cancelled' ? 'text-muted-foreground line-through' : 'font-medium'}>{formatEuro(o.totalCents)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} />
    </ListPage>
  )
}
