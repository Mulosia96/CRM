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
  // Each column on its own Studio surface.
  const panel = (key: TabKey) => cn(tab === key ? 'block' : 'hidden', 'min-w-0 self-start rounded-xl border bg-card p-4 lg:block')
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Sezioni della scheda" className="flex gap-1 rounded-lg border bg-card p-0.5 lg:hidden">
        {TABS.map(t => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            className={cn(
              'flex-1 rounded-md px-3 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
              tab === t.key ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground',
            )}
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
