import Link from 'next/link'
import type { Period } from '@/features/home/stats'
import { cn } from '@/lib/utils'

export const PERIOD_LABEL: Record<Period, string> = { oggi: 'Oggi', '30g': '30 giorni', anno: 'Anno' }

/** Oggi / 30 giorni / Anno, kept in the address (?periodo=) so the page can be shared and reloaded. */
export function PeriodSwitch({ current, basePath }: { current: Period; basePath: string }) {
  return (
    <nav aria-label="Periodo" className="flex rounded-lg border bg-card p-0.5 text-sm">
      {(Object.keys(PERIOD_LABEL) as Period[]).map(p => (
        <Link
          key={p}
          href={`${basePath}?periodo=${p}`}
          aria-current={p === current ? 'true' : undefined}
          className={cn(
            'rounded-md px-3 py-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
            p === current && 'bg-accent font-medium text-foreground',
          )}
        >
          {PERIOD_LABEL[p]}
        </Link>
      ))}
    </nav>
  )
}
