'use client'

import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { ChartType } from '@/features/reports/spec'
import { BigNumber, Bars, HBars, ItalyMap, Lines, Pie, PivotView, TableView, type Select } from './charts'
import { downloadChartImage, imageName } from './download-image'
import { describe, type ChartData } from './shape'

export type ChartOptions = { type: ChartType; stacked?: boolean; horizontal?: boolean; donut?: boolean }

/**
 * One report drawn as the chosen chart (design §7.2), with a sentence that describes it and the table of its data
 * one click away. The data is the same for every chart: changing the type never runs the report again.
 */
export function ReportChart({
  data,
  chart,
  title,
  onSelect,
  truncated,
  height,
  image,
}: {
  data: ChartData
  chart: ChartOptions
  title: string
  onSelect?: Select
  truncated?: boolean
  /** Height of bar and line charts (a dashboard tile sets it from its size). */
  height?: number
  /** With the export permission: "Scarica come immagine", with this line under the title (the period). */
  image?: { subtitle: string }
}) {
  const figure = useRef<HTMLElement>(null)
  const [asTable, setAsTable] = useState(false)
  const sentence = describe(data, title)
  const empty = data.rows.length === 0 || (data.splits.length > 0 && data.rows.every(r => r.value === 0))
  const tableLike = chart.type === 'table' || chart.type === 'pivot'

  let body: React.ReactNode
  if (empty && chart.type !== 'number') body = <p className="py-8 text-center text-sm text-muted-foreground">Nessun dato in questo periodo.</p>
  else if (asTable && !tableLike) body = <TableView data={data} onSelect={onSelect} />
  else
    switch (chart.type) {
      case 'number':
        body = <BigNumber data={data} />
        break
      case 'table':
        body = <TableView data={data} onSelect={onSelect} />
        break
      case 'pivot':
        body = <PivotView data={data} />
        break
      case 'pie':
        body = <Pie data={data} donut={chart.donut} onSelect={onSelect} height={height} />
        break
      case 'line':
        body = <Lines data={data} onSelect={onSelect} height={height} />
        break
      case 'map':
        body = <ItalyMap data={data} onSelect={onSelect} height={height} />
        break
      case 'bar': {
        const many = data.splits.length === 1 && !data.splits[0].time && data.rows.length > 12
        body =
          (chart.horizontal || many) && data.splits.length === 1 ? (
            <HBars data={data} onSelect={onSelect} />
          ) : (
            <Bars data={data} stacked={chart.stacked} onSelect={onSelect} height={height} />
          )
        break
      }
    }

  return (
    <figure ref={figure} className="m-0 space-y-2">
      <figcaption className="sr-only">{sentence}</figcaption>
      {body}
      {(truncated || (!tableLike && chart.type !== 'number' && !empty)) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {truncated ? <p className="text-xs text-muted-foreground">Mostrati i primi 1.000 gruppi: l’export in Excel li ha tutti.</p> : <span />}
          {!tableLike && chart.type !== 'number' && !empty && (
            <div className="flex flex-wrap gap-1">
              {image && !asTable && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => figure.current && downloadChartImage(figure.current, title, image.subtitle, imageName(title))}
                >
                  Scarica come immagine
                </Button>
              )}
              <Button type="button" variant="ghost" size="sm" aria-pressed={asTable} onClick={() => setAsTable(v => !v)}>
                {asTable ? 'Mostra il grafico' : 'Mostra come tabella'}
              </Button>
            </div>
          )}
        </div>
      )}
    </figure>
  )
}
