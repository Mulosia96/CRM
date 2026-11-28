'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { Bell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { markNotificationsRead } from '@/features/notifications/actions'

export type BellItem = { id: string; title: string; body: string | null; href: string | null; read: boolean; when: string }

/** The bell in the top bar: the notices of the CRM, with how many are not read yet. */
export function NotificationsBell({ items, unread }: { items: BellItem[]; unread: number }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const open = (item: BellItem) =>
    startTransition(async () => {
      if (!item.read) await markNotificationsRead([item.id])
      if (item.href) router.push(item.href)
      else router.refresh()
    })
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className="relative" aria-label={unread > 0 ? `Avvisi: ${unread} da leggere` : 'Avvisi'} />}
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Avvisi</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">Nessun avviso per ora.</p>
        ) : (
          items.map(item => (
            <DropdownMenuItem key={item.id} disabled={pending} onClick={() => open(item)} className="flex flex-col items-start gap-0.5 py-2">
              <span className={item.read ? 'text-sm text-muted-foreground' : 'text-sm font-semibold'}>{item.title}</span>
              {item.body && <span className="line-clamp-2 text-xs text-muted-foreground">{item.body}</span>}
              <span className="text-xs text-muted-foreground">{item.when}</span>
            </DropdownMenuItem>
          ))
        )}
        {unread > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  await markNotificationsRead('all')
                  router.refresh()
                })
              }
            >
              Segna tutti come letti
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
