'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { PanelLeftClose, PanelLeftOpen, Settings, Trash2 } from 'lucide-react'
import { savePreferences } from '@/features/preferences/actions'
import type { NavGroup, NavItem } from '@/features/accounts/modules'
import { cn } from '@/lib/utils'
import { AccountSwitcher } from './account-switcher'
import { NAV_ICONS } from './nav-icons'
import { ThemeSwitch } from './theme-switch'

type Props = {
  items: NavItem[]
  accountName: string
  accounts: { id: string; name: string }[]
  currentAccountId: string
  collapsed: boolean
}

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + '/')
}

const GROUP_LABEL: Record<NavGroup, string | null> = { main: null, marketing: 'Marketing' }

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  collapsed,
}: {
  href: string
  label: string
  icon: React.ElementType
  active: boolean
  collapsed: boolean
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
      className={cn(
        'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
        active && 'bg-accent text-foreground',
        collapsed && 'justify-center px-0',
      )}
    >
      <Icon className="size-[18px] shrink-0" aria-hidden />
      {!collapsed && label}
    </Link>
  )
}

/** Computer menu (design 2026-11-02 §3.1): grouped entries with icon and name; can shrink to icons only. */
export function Sidebar({ items, accountName, accounts, currentAccountId, collapsed: initial }: Props) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(initial)
  const groups = (['main', 'marketing'] as const).map(g => ({ key: g, items: items.filter(i => i.group === g) })).filter(g => g.items.length > 0)

  function toggle() {
    const next = !collapsed
    setCollapsed(next)
    void savePreferences({ navCollapsed: next })
  }

  return (
    <aside className={cn('hidden shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200 md:flex', collapsed ? 'w-16' : 'w-60')}>
      <div className={cn('flex items-center gap-2 p-3', collapsed && 'flex-col')}>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground" aria-hidden>
          {accountName.slice(0, 1).toUpperCase()}
        </span>
        {!collapsed &&
          (accounts.length > 1 ? (
            <div className="min-w-0 flex-1">
              <AccountSwitcher accounts={accounts} currentAccountId={currentAccountId} />
            </div>
          ) : (
            <p className="min-w-0 flex-1 truncate font-semibold">{accountName}</p>
          ))}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? 'Allarga menu' : 'Restringi menu'}
          title={collapsed ? 'Allarga menu' : 'Restringi menu'}
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          {collapsed ? <PanelLeftOpen className="size-[18px]" aria-hidden /> : <PanelLeftClose className="size-[18px]" aria-hidden />}
        </button>
      </div>
      <nav aria-label="Menu principale" data-collapsed={String(collapsed)} className="flex flex-1 flex-col gap-4 px-2 pb-2">
        {groups.map(g => {
          const label = GROUP_LABEL[g.key]
          const id = `nav-group-${g.key}`
          return (
            <div key={g.key} role="group" aria-labelledby={label ? id : undefined} className="flex flex-col gap-0.5">
              {label &&
                (collapsed ? (
                  <span id={id} className="sr-only">
                    {label}
                  </span>
                ) : (
                  <span id={id} className="px-3 pb-1 text-xs font-medium text-muted-foreground">
                    {label}
                  </span>
                ))}
              {g.items.map(item => {
                const open = isActive(pathname, item.href)
                const child = item.children?.find(c => isActive(pathname, c.href))
                return (
                  <div key={item.key} className="flex flex-col gap-0.5">
                    <NavLink href={item.href} label={item.label} icon={NAV_ICONS[item.key]} active={open && !child} collapsed={collapsed} />
                    {open && !collapsed && item.children && (
                      <ul className="ml-9 flex flex-col gap-0.5">
                        {item.children.map(c => (
                          <li key={c.href}>
                            <Link
                              href={c.href}
                              aria-current={c === child ? 'page' : undefined}
                              className={cn(
                                'block rounded-lg px-3 py-1.5 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
                                c === child && 'bg-accent text-foreground',
                              )}
                            >
                              {c.label}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })}
        <div className="mt-auto flex flex-col gap-0.5 border-t pt-2">
          <NavLink href="/cestino" label="Cestino" icon={Trash2} active={isActive(pathname, '/cestino')} collapsed={collapsed} />
          <NavLink href="/impostazioni" label="Impostazioni" icon={Settings} active={isActive(pathname, '/impostazioni')} collapsed={collapsed} />
          {!collapsed && <ThemeSwitch className="mx-1 mt-2" />}
        </div>
      </nav>
    </aside>
  )
}
