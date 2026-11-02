import { BottomBar } from '@/components/app-shell/bottom-bar'
import { CommandPalette } from '@/components/command-palette'
import { Sidebar } from '@/components/app-shell/sidebar'
import { UserMenu } from '@/components/app-shell/user-menu'
import { navItems } from '@/features/accounts/modules'
import { ThemeSync } from '@/components/app-shell/theme-sync'
import { withUserDb } from '@/db/client'
import { getPreferences } from '@/features/preferences/service'
import { getAppContext } from '@/lib/context'

export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const ctx = await getAppContext()
  const items = navItems(ctx.account.modules, ctx.role)
  const prefs = await withUserDb(ctx.userId, tx => getPreferences(tx, ctx.userId))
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
          <UserMenu email={ctx.email} />
        </header>
        <main className="flex-1 pb-20 md:pb-0">{children}</main>
      </div>
      <BottomBar items={items} />
    </div>
  )
}
