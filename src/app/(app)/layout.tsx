import { BottomBar } from '@/components/app-shell/bottom-bar'
import { CommandPalette } from '@/components/command-palette'
import { Sidebar } from '@/components/app-shell/sidebar'
import { UserMenu } from '@/components/app-shell/user-menu'
import { NotificationsBell } from '@/components/app-shell/notifications-bell'
import { navItems } from '@/features/accounts/modules'
import { ThemeSync } from '@/components/app-shell/theme-sync'
import { withUserDb } from '@/db/client'
import { getPreferences } from '@/features/preferences/service'
import { listNotifications, unreadCount } from '@/features/notifications/service'
import { formatDateTime } from '@/lib/format'
import { getAppContext } from '@/lib/context'
import { missingAcceptances } from '@/features/legal/acceptance'
import { redirect } from 'next/navigation'

export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const ctx = await getAppContext()
  // The owner accepts the terms and the data agreement first (account created by Simone, or a new version).
  if (ctx.role.owner && (await withUserDb(ctx.userId, tx => missingAcceptances(tx, ctx.account.id))).length > 0) redirect('/accetta')
  const items = navItems(ctx.account.modules, ctx.role)
  const { prefs, notices, unread } = await withUserDb(ctx.userId, async tx => ({
    prefs: await getPreferences(tx, ctx.userId),
    notices: await listNotifications(tx, ctx.account.id, { limit: 10 }),
    unread: await unreadCount(tx, ctx.account.id),
  }))
  return (
    <div className="flex min-h-dvh w-full">
      <ThemeSync saved={prefs.theme} />
      <Sidebar items={items} accountName={ctx.account.name} accounts={ctx.accounts} currentAccountId={ctx.account.id} collapsed={prefs.navCollapsed} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur">
          <p className="truncate font-semibold md:hidden">{ctx.account.name}</p>
          <div className="flex flex-1 justify-end md:justify-start">
            <CommandPalette />
          </div>
          <NotificationsBell
            unread={unread}
            items={notices.map(n => ({ id: n.id, title: n.title, body: n.body, href: n.href, read: !!n.readAt, when: formatDateTime(n.createdAt) }))}
          />
          <UserMenu email={ctx.email} />
        </header>
        <main className="flex-1 pb-20 md:pb-0">{children}</main>
      </div>
      <BottomBar items={items} />
    </div>
  )
}
