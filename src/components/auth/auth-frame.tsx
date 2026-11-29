import { LegalLinks } from '@/components/legal/legal-links'

/**
 * Frame of the pages outside the CRM (sign in, sign up, password, welcome, and the pages people reach from an email):
 * the mark on top, the card in the middle. `name` is the CRM, or the business for its customers.
 */
export function AuthFrame({ children, name = 'CRM', legal = false }: { children: React.ReactNode; name?: string; legal?: boolean }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background p-4">
      <p className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-sm text-primary-foreground" aria-hidden>
          {name.slice(0, 1).toUpperCase()}
        </span>
        {name}
      </p>
      {children}
      {legal && <LegalLinks />}
    </main>
  )
}
