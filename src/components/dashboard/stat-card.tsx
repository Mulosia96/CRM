import { cn } from '@/lib/utils'

const PERCENT = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, signDisplay: 'exceptZero' })

/** A main figure of the dashboard, with the change against the period before (green when it grows). */
export function StatCard({ label, value, delta }: { label: string; value: string; delta?: { percent: number | null; compared: string } }) {
  return (
    <div role="group" aria-label={label} className="rounded-xl border bg-card p-4">
      <span className="text-sm text-muted-foreground">{label}</span>
      <b className="mt-0.5 mb-1 block text-2xl font-semibold tracking-tight tabular-nums">{value}</b>
      {delta?.percent != null && (
        <span
          className={cn(
            'text-xs font-medium',
            delta.percent > 0 && 'text-success',
            delta.percent < 0 && 'text-destructive',
            delta.percent === 0 && 'text-muted-foreground',
          )}
        >
          {PERCENT.format(delta.percent)}% {delta.compared}
        </span>
      )}
    </div>
  )
}

/** Change in percent, or null when there is nothing to compare with. */
export function percentChange(value: number, previous: number | null): number | null {
  if (previous === null || previous === 0) return null
  return ((value - previous) / previous) * 100
}
