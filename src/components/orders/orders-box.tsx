import Link from 'next/link'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ORDER_STATUS_LABEL } from '@/features/orders/schema'
import type { OrderRow } from '@/features/orders/service'
import { formatDate } from '@/lib/format'
import { formatEuro } from '@/lib/money'

/** "Ordini" box on a person or company page: the last orders and a shortcut to a new one. */
export function OrdersBox({ orders, total, newHref }: { orders: OrderRow[]; total: number; newHref?: string }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">Ordini{total > 0 && ` (${total})`}</h2>
        {newHref && (
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={newHref} />}>
            <Plus aria-hidden />
            Nuovo ordine
          </Button>
        )}
      </div>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
        {orders.length === 0 && <li className="p-2 text-muted-foreground">Nessun ordine.</li>}
        {orders.map(o => (
          <li key={o.id}>
            <Link href={`/ordini/${o.id}`} className="flex justify-between gap-2 p-2 hover:bg-muted/50">
              <span>
                {formatDate(o.orderedAt)}
                {o.status !== 'completed' && <span className="text-muted-foreground"> · {ORDER_STATUS_LABEL[o.status]}</span>}
              </span>
              <span className={o.status === 'cancelled' ? 'text-muted-foreground line-through' : 'font-medium'}>{formatEuro(o.totalCents)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
