'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Settings, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { NavItem } from '@/features/accounts/modules'
import { AccountSwitcher } from './account-switcher'
import { NAV_ICONS } from './nav-icons'
import { ThemeSwitch } from './theme-switch'

type Props = {
  items: NavItem[]
  accountName: string
  accounts: { id: string; name: string }[]
  currentAccountId: string
}

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + '/')
}

export function Sidebar({ items, accountName, accounts, currentAccountId }: Props) {
  const pathname = usePathname()
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r bg-sidebar md:flex">
      <div className="border-b p-3">
        {accounts.length > 1 ? (
          <AccountSwitcher accounts={accounts} currentAccountId={currentAccountId} />
        ) : (
          <p className="truncate px-2 font-semibold">{accountName}</p>
        )}
      </div>
      <nav aria-label="Menu principale" className="flex flex-1 flex-col gap-1 p-2">
        {items.map(item => {
          const Icon = NAV_ICONS[item.key]
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={isActive(pathname, item.href) ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-sidebar-accent',
                isActive(pathname, item.href) && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
              )}
            >
              <Icon className="size-4" aria-hidden />
              {item.label}
            </Link>
          )
        })}
        <div className="mt-auto flex flex-col gap-1 border-t pt-2">
          <Link href="/cestino" className="flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-sidebar-accent">
            <Trash2 className="size-4" aria-hidden />
            Cestino
          </Link>
          <Link href="/impostazioni" className="flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-sidebar-accent">
            <Settings className="size-4" aria-hidden />
            Impostazioni
          </Link>
          <ThemeSwitch className="mx-1 mt-1" />
        </div>
      </nav>
    </aside>
  )
}
