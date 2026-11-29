import Link from 'next/link'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { DealRow } from '@/features/sales/deals'
import { formatEuro } from '@/lib/money'

/** "Trattative" box on a person or company page: their deals and a shortcut to a new one. */
export function DealsBox({ deals, newHref }: { deals: DealRow[]; newHref?: string }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">Trattative{deals.length > 0 && ` (${deals.length})`}</h2>
        {newHref && (
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={newHref} />}>
            <Plus aria-hidden />
            Nuova trattativa
          </Button>
        )}
      </div>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
        {deals.length === 0 && <li className="p-2 text-muted-foreground">Nessuna trattativa.</li>}
        {deals.map(d => (
          <li key={d.id}>
            <Link href={`/trattative/${d.id}`} className="flex justify-between gap-2 p-2 hover:bg-muted/50">
              <span className="min-w-0">
                <span className="block truncate font-medium">{d.title}</span>
                <span className="text-muted-foreground">{d.stageName}</span>
              </span>
              <span className="shrink-0 tabular-nums">{formatEuro(d.valueCents)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
