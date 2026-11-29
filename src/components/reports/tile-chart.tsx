'use client'

import { useState } from 'react'
import type { ReportResult } from '@/features/reports/run'
import { PERIOD_LABEL, periodText, type PeriodPreset, type ReportSpec } from '@/features/reports/spec'
import { PeopleDialog } from './people-dialog'
import { ReportChart } from './report-chart'

/** The chart of a dashboard tile: a bar, a slice or a cell opens the people behind it, in the period of the page. */
export function TileChart({
  result,
  spec,
  title,
  height,
  period,
  canMakeSegment,
  canExport,
}: {
  result: ReportResult
  spec: ReportSpec
  title: string
  height: number
  period?: PeriodPreset
  canMakeSegment: boolean
  canExport: boolean
}) {
  const [picked, setPicked] = useState<{ keys: (string | null)[]; label: string } | null>(null)
  return (
    <>
      <ReportChart
        data={result}
        chart={spec.chart}
        title={title}
        truncated={result.truncated}
        height={height}
        image={canExport ? { subtitle: period ? PERIOD_LABEL[period] : periodText(spec.period) } : undefined}
        onSelect={keys => {
          const row = result.rows.find(r => JSON.stringify(r.keys.slice(0, keys.length)) === JSON.stringify(keys))
          setPicked({ keys, label: row ? row.labels.slice(0, keys.length).join(' · ') : 'Le persone' })
        }}
      />
      {picked && (
        <PeopleDialog
          spec={spec}
          keys={picked.keys}
          label={picked.label}
          period={period ? { preset: period } : undefined}
          canMakeSegment={canMakeSegment}
          onClose={() => setPicked(null)}
        />
      )}
    </>
  )
}
