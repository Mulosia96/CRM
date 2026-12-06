'use client'

import { Lines } from '@/components/reports/charts'
import type { ChartData } from '@/components/reports/shape'

/** The score in time: one line, the oldest analysis on the left. A table with the same numbers is next to it. */
export function SeoHistoryChart({ points }: { points: { label: string; score: number }[] }) {
  const data: ChartData = {
    unit: 'count',
    measureLabel: 'Punteggio',
    splits: [{ label: 'Analisi' }],
    rows: points.map(p => ({ keys: [p.label], labels: [p.label], value: p.score })),
    additive: false,
  }
  return <Lines data={data} height={200} />
}
