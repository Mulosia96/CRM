import { guardAny } from '@/lib/guard'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { withUserDb } from '@/db/client'
import { CHANNEL_LABEL, ORDER_STATUS_LABEL } from '@/features/orders/schema'
import { getOrder } from '@/features/orders/service'
import { getAppContext } from '@/lib/context'
import { formatDateTime } from '@/lib/format'
import { formatEuro } from '@/lib/money'
import { OrderActions } from './order-actions'

const UUID = /^[0-9a-f-]{36}$/i

export default async function OrderPage({ params }: PageProps<'/ordini/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const ctx = await getAppContext()
  guardAny(ctx, ['orders', 'view'], ['loyalty_desk', 'view'])
  const o = await withUserDb(ctx.userId, tx => getOrder(tx, ctx.account.id, id))
  if (!o) notFound()
  const owner = o.contactId ? `/contatti/${o.contactId}` : o.companyId ? `/aziende/${o.companyId}` : null

  return (
    <div className="max-w-2xl space-y-4 p-4">
      <div>
        <Link href="/ordini" className="text-sm text-muted-foreground hover:underline">
          ← Ordini
        </Link>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">
          Ordine di {formatEuro(o.totalCents)}
          <Badge variant={o.status === 'cancelled' ? 'destructive' : o.status === 'pending' ? 'secondary' : 'default'}>{ORDER_STATUS_LABEL[o.status]}</Badge>
        </h1>
        <p className="text-sm text-muted-foreground">
          {formatDateTime(o.orderedAt)} · {CHANNEL_LABEL[o.channel]}
          {o.externalId && ` · n. ${o.externalId}`}
        </p>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Cliente</dt>
        <dd>
          {owner ? (
            <Link href={owner} className="underline">
              {o.customer ?? 'Apri la scheda'}
            </Link>
          ) : (
            'Non indicato'
          )}
        </dd>
        <dt className="text-muted-foreground">Pagato</dt>
        <dd>{formatEuro(o.paidCents)}</dd>
        {o.pointsExpected > 0 && (
          <>
            <dt className="text-muted-foreground">Punti</dt>
            <dd>
              {o.pointsExpected} {o.status === 'pending' ? 'al ritiro' : o.status === 'completed' ? 'accreditati' : 'non accreditati'}
            </dd>
          </>
        )}
        {o.notes && (
          <>
            <dt className="text-muted-foreground">Note</dt>
            <dd className="whitespace-pre-wrap">{o.notes}</dd>
          </>
        )}
      </dl>

      {o.lines.length > 0 && (
        <ul className="divide-y rounded-md border text-sm">
          {o.lines.map(l => (
            <li key={l.id} className="flex justify-between gap-3 p-2">
              <span>
                {l.quantity} × {l.name}
              </span>
              <span>{l.isReward ? 'Omaggio' : formatEuro(l.quantity * l.unitPriceCents)}</span>
            </li>
          ))}
        </ul>
      )}

      {o.status === 'pending' && <OrderActions id={o.id} />}
    </div>
  )
}
