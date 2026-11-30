import { BottomBar } from '@/components/app-shell/bottom-bar'
import { CommandPalette } from '@/components/command-palette'
import { Sidebar } from '@/components/app-shell/sidebar'
import { UserMenu } from '@/components/app-shell/user-menu'
import { HelpMenu } from '@/components/app-shell/help-menu'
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
import { PlanBand } from '@/components/app-shell/plan-band'
import { activeSupportGrant } from '@/features/support/access'
import { describeStatus } from '@/features/billing/status'
import { getSubscription } from '@/features/billing/subscription'
import { AssistantPanel } from '@/components/ai/assistant-panel'
import { assistantStateFor } from '@/features/ai/state'
import { assistantJobs } from '@/features/ai/jobs'
import { can } from '@/features/members/permissions'

export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const ctx = await getAppContext()
  // The owner accepts the terms and the data agreement first (account created by Simone, or a new version).
  if (ctx.role.owner && (await withUserDb(ctx.userId, tx => missingAcceptances(tx, ctx.account.id))).length > 0) redirect('/accetta')
  const items = navItems(ctx.account.modules, ctx.role)
  const { prefs, notices, unread, subscription, support } = await withUserDb(ctx.userId, async tx => ({
    prefs: await getPreferences(tx, ctx.userId),
    notices: await listNotifications(tx, ctx.account.id, { limit: 10 }),
    unread: await unreadCount(tx, ctx.account.id),
    // Only the owner reads the subscription (RLS); the others know only whether the account is in read-only.
    subscription: ctx.role.owner ? await getSubscription(tx, ctx.account.id) : null,
    support: await activeSupportGrant(tx, ctx.account.id),
  }))
  const assistant = await assistantStateFor({ accountId: ctx.account.id, role: ctx.role })
  const band = subscription
    ? describeStatus(subscription).warning
    : ctx.role.readOnly
      ? 'Il CRM è in sola lettura: puoi vedere ed esportare tutto. Per tornare a lavorare il titolare deve scegliere un piano.'
      : null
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
          {(assistant.show || (assistant.upsell && ctx.role.owner)) && (
            <AssistantPanel
              jobs={assistantJobs(ctx.role, ctx.account.modules)}
              canAskReport={can(ctx.role, 'reports', 'edit')}
              upsell={!assistant.show}
              owner={ctx.role.owner}
              credits={{ left: assistant.room.left, limit: assistant.room.limit }}
            />
          )}
          <HelpMenu />
          <UserMenu email={ctx.email} />
        </header>
        {ctx.role.support ? (
          <PlanBand
            label="Accesso dell’assistenza"
            text={`Stai lavorando come assistenza nel CRM di ${ctx.account.name} fino al ${formatDateTime(ctx.role.support.until)}: niente export né cancellazioni, ogni modifica va nel registro.`}
          />
        ) : (
          support && (
            <PlanBand
              label="Accesso dell’assistenza"
              text={`L’assistenza può vedere i dati fino al ${formatDateTime(support.expiresAt)}.`}
              link={ctx.role.owner ? { href: '/impostazioni/utenti', label: 'Gestisci l’accesso' } : undefined}
            />
          )
        )}
        {band && <PlanBand text={band} link={ctx.role.owner ? { href: '/impostazioni/abbonamento', label: 'Apri l’abbonamento' } : undefined} />}
        <main className="flex-1 pb-20 md:pb-0">{children}</main>
      </div>
      <BottomBar items={items} />
    </div>
  )
}
