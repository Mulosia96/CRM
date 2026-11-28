import Link from 'next/link'
import { cn } from '@/lib/utils'

/** Schema and results of an automation. */
export function AutomationTabs({ id, current }: { id: string; current: 'schema' | 'risultati' }) {
  const tabs = [
    { key: 'schema', label: 'Schema', href: `/automazioni/${id}` },
    { key: 'risultati', label: 'Risultati', href: `/automazioni/${id}/risultati` },
  ] as const
  return (
    <nav aria-label="Parti dell’automazione" className="flex gap-2 border-b">
      {tabs.map(t => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === current ? 'page' : undefined}
          className={cn(
            '-mb-px border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
            t.key === current ? 'border-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  )
}
