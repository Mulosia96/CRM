'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'

const TABS = [
  { key: 'data', label: 'Dati' },
  { key: 'timeline', label: 'Cronologia' },
  { key: 'links', label: 'Collegamenti' },
] as const

type TabKey = (typeof TABS)[number]['key']

/**
 * Record page (design §5.2): data on the left, timeline in the middle, links on the right.
 * On phones it becomes one column with the three tabs.
 */
export function RecordLayout({ data, timeline, links }: { data: React.ReactNode; timeline: React.ReactNode; links: React.ReactNode }) {
  const [tab, setTab] = useState<TabKey>('data')
  const panel = (key: TabKey) => cn(tab === key ? 'block' : 'hidden', 'lg:block min-w-0')
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Sezioni della scheda" className="flex gap-1 rounded-md bg-muted p-1 lg:hidden">
        {TABS.map(t => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            className={cn('flex-1 rounded px-3 py-1.5 text-sm', tab === t.key ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground')}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,3fr)]">
        <div className={panel('data')}>{data}</div>
        <div className={panel('timeline')}>{timeline}</div>
        <div className={panel('links')}>{links}</div>
      </div>
    </div>
  )
}
