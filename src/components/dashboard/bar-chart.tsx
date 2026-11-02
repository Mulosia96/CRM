/** Bar heights proportional to the largest value; a value above zero never disappears (at least 2 px). */
export function barScale(values: number[], height: number): number[] {
  const max = Math.max(0, ...values)
  if (max === 0) return values.map(() => 0)
  return values.map(v => (v > 0 ? Math.max(2, Math.round((v / max) * height)) : 0))
}

const SHORT_DATE = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const shortDate = (iso: string) => SHORT_DATE.format(new Date(iso + 'T00:00:00Z')).replace('.', '')

/** Words for the trend: the last 4 weeks against the 4 before. */
function trend(values: number[]): string {
  const half = Math.floor(values.length / 2)
  const before = values.slice(0, half).reduce((a, b) => a + b, 0)
  const after = values.slice(half).reduce((a, b) => a + b, 0)
  if (before === 0 && after === 0) return 'ancora a zero'
  if (after > before * 1.1) return 'in crescita'
  if (after < before * 0.9) return 'in calo'
  return 'stabili'
}

const W = 420
const BASE = 140
const BAR = 34

/** Weekly bars (design 2026-11-02, Studio): the current week in the success colour; described in words for screen readers. */
export function BarChart({
  data,
  label,
  format = n => n.toLocaleString('it-IT'),
}: {
  data: { weekStart: string; value: number }[]
  label: string
  format?: (n: number) => string
}) {
  const values = data.map(d => d.value)
  const heights = barScale(values, 118)
  const step = data.length > 1 ? (W - 20 - BAR) / (data.length - 1) : 0
  const last = data.length - 1
  const description = `${label} delle ultime ${data.length} settimane, ${trend(values)}. Questa settimana: ${format(values[last] ?? 0)}.`

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${BASE + 1}`} role="img" aria-label={description} className="block h-auto w-full">
        <line x1="0" x2={W} y1={BASE + 0.5} y2={BASE + 0.5} className="stroke-border" />
        {data.map((d, i) => (
          <rect
            key={d.weekStart}
            x={10 + i * step}
            y={BASE - heights[i]}
            width={BAR}
            height={heights[i]}
            rx="5"
            className={i === last ? 'fill-success' : 'fill-primary opacity-55'}
          >
            <title>{`Settimana dal ${shortDate(d.weekStart)}: ${format(d.value)}`}</title>
          </rect>
        ))}
      </svg>
      {data.length > 0 && (
        // Outside the drawing, so the text keeps its size however wide the chart is.
        <figcaption aria-hidden className="mt-1.5 flex justify-between px-[2.4%] text-xs text-muted-foreground">
          <span>{shortDate(data[0].weekStart)}</span>
          <span>questa settimana</span>
        </figcaption>
      )}
    </figure>
  )
}
