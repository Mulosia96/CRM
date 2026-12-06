import Link from 'next/link'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FREQUENCY_LABEL } from '@/features/contracts/dates'
import type { ContractRow } from '@/features/contracts/service'
import { formatDate } from '@/lib/format'
import { formatEuro } from '@/lib/money'
import { ContractStateBadge } from './state-badge'

/** "Contratti" box on a person or company page: their contracts and a shortcut to a new one. */
export function ContractsBox({ contracts, newHref }: { contracts: ContractRow[]; newHref?: string }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">Contratti{contracts.length > 0 && ` (${contracts.length})`}</h2>
        {newHref && (
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={newHref} />}>
            <Plus aria-hidden />
            Nuovo contratto
          </Button>
        )}
      </div>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
        {contracts.length === 0 && <li className="p-2 text-muted-foreground">Nessun contratto.</li>}
        {contracts.map(c => (
          <li key={c.id}>
            <Link href={`/contratti/${c.id}`} className="flex justify-between gap-2 p-2 hover:bg-muted/50">
              <span className="min-w-0">
                <span className="block truncate font-medium">{c.title}</span>
                <span className="flex flex-wrap items-center gap-1 text-muted-foreground">
                  <ContractStateBadge state={c.state} />
                  {c.endsOn ? `fino al ${formatDate(c.endsOn)}` : 'senza scadenza'}
                </span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                {formatEuro(c.valueCents)}
                <span className="block text-xs text-muted-foreground">{FREQUENCY_LABEL[c.frequency]}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
