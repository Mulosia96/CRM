import Link from 'next/link'
import { requireAdmin } from '@/features/admin/guard'

export const metadata = { title: { default: 'Pannello', template: '%s · Pannello' } }

const NAV = [
  { href: '/pannello', label: 'Account' },
  { href: '/pannello/nuovo', label: 'Nuovo account' },
  { href: '/pannello/piani', label: 'Piani' },
  { href: '/pannello/segnalazioni', label: 'Segnalazioni' },
  { href: '/pannello/avvisi', label: 'Avvisi' },
]

/** Simone's panel (plan tappa 8, Task 9): its own menu, only for the platform admins. */
export default async function PanelLayout({ children }: LayoutProps<'/pannello'>) {
  await requireAdmin()
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <p className="font-semibold">Pannello</p>
          <nav aria-label="Pannello" className="flex flex-1 flex-wrap gap-1 text-sm">
            {NAV.map(n => (
              <Link key={n.href} href={n.href} className="rounded-md px-2 py-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                {n.label}
              </Link>
            ))}
          </nav>
          <Link href="/inizio" className="text-sm text-primary underline-offset-4 hover:underline">
            Torna al CRM
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">{children}</main>
    </div>
  )
}
