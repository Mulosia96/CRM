import Link from 'next/link'
import { ArrowLeft, CircleHelp } from 'lucide-react'

/** Top of every page (Studio): optional way back, title, one line of description, actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
  back,
  help,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  back?: { href: string; label: string }
  /** The guide page that explains this part ("Come funziona?"). */
  help?: string
}) {
  return (
    <header className="space-y-2">
      {back && (
        <Link
          href={back.href}
          className="inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          {help && (
            <Link
              href={help}
              className="mt-1 inline-flex items-center gap-1 rounded-md text-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CircleHelp className="size-4" aria-hidden />
              Come funziona?
            </Link>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  )
}
