/** Frame of the pages before entering the CRM (sign in, sign up, password, welcome): the mark on top, the card in the middle. */
export function AuthFrame({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background p-4">
      <p className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-sm text-primary-foreground" aria-hidden>
          C
        </span>
        CRM
      </p>
      {children}
    </main>
  )
}
