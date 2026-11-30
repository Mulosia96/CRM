import Link from 'next/link'
import { Panel } from '@/components/layout/panel'
import type { LinkGroup } from '@/features/links/service'

/** "Collegato a": the other parts of the CRM that use this thing or that it uses, with links (plan tappa 10, Task 7). */
export function LinkedTo({ groups, empty = 'Non è usato altrove.', className }: { groups: LinkGroup[]; empty?: string | null; className?: string }) {
  if (groups.length === 0 && empty === null) return null
  return (
    <Panel title="Collegato a" className={className}>
      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <dl className="space-y-3 text-sm">
          {groups.map(g => (
            <div key={g.title}>
              <dt className="text-xs font-medium text-muted-foreground">{g.title}</dt>
              <dd>
                <ul className="mt-1 space-y-1">
                  {g.items.map((item, i) => (
                    <li key={`${item.label}-${i}`} className="flex flex-wrap items-baseline gap-x-2">
                      {item.href ? (
                        <Link href={item.href} className="font-medium hover:underline">
                          {item.label}
                        </Link>
                      ) : (
                        <span className="font-medium">{item.label}</span>
                      )}
                      {item.note && <span className="text-xs text-muted-foreground">{item.note}</span>}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  )
}
