import { cn } from '@/lib/utils'

/** The Studio surface: a bordered card with an optional title and actions (the boxes of the approved mockup). */
export function Panel({
  title,
  actions,
  className,
  children,
  ...rest
}: { title?: React.ReactNode; actions?: React.ReactNode; className?: string; children: React.ReactNode } & Omit<React.ComponentProps<'section'>, 'title'>) {
  return (
    <section className={cn('rounded-xl border bg-card p-4 text-card-foreground', className)} {...rest}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="font-semibold">{title}</h2>}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}
