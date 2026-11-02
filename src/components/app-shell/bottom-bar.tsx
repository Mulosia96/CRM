'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { MoreHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { NavItem } from '@/features/accounts/modules'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { NAV_ICONS } from './nav-icons'
import { isActive } from './sidebar'
import { THEME_LABEL, useThemeChoice } from './theme-switch'

const MAX_VISIBLE = 4

/** Phone navigation: up to 4 items plus "Altro" for the rest. */
export function BottomBar({ items }: { items: NavItem[] }) {
  const pathname = usePathname()
  const { choice, choose } = useThemeChoice()
  const visible = items.slice(0, MAX_VISIBLE)
  const rest = items.slice(MAX_VISIBLE)
  return (
    <nav
      aria-label="Menu in basso"
      className="fixed inset-x-0 bottom-0 z-40 grid border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
      style={{ gridTemplateColumns: `repeat(${visible.length + 1}, minmax(0, 1fr))` }}
    >
      {visible.map(item => {
        const Icon = NAV_ICONS[item.key]
        const active = isActive(pathname, item.href)
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn('flex flex-col items-center gap-1 py-2 text-xs', active ? 'text-primary' : 'text-muted-foreground')}
          >
            <Icon className="size-5" aria-hidden />
            {item.label}
          </Link>
        )
      })}
      <DropdownMenu>
        <DropdownMenuTrigger className="flex flex-col items-center gap-1 py-2 text-xs text-muted-foreground">
          <MoreHorizontal className="size-5" aria-hidden />
          Altro
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top">
          {rest.map(item => (
            <DropdownMenuItem key={item.key} render={<Link href={item.href} />}>
              {item.label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem render={<Link href="/cestino" />}>Cestino</DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/impostazioni" />}>Impostazioni</DropdownMenuItem>
          {(['dark', 'light', 'system'] as const).map(t => (
            <DropdownMenuItem key={t} onClick={() => choose(t)} aria-current={choice === t ? 'true' : undefined}>
              Tema: {THEME_LABEL[t]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  )
}
