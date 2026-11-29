import Link from 'next/link'
import { TriangleAlert } from 'lucide-react'

/**
 * A band on top of every page (plan tappa 8): the state of the plan (the owner gets the button, the others only learn
 * that the CRM is read-only) and the support access while it lasts.
 */
export function PlanBand({ text, link, label = 'Avviso sull’abbonamento' }: { text: string; link?: { href: string; label: string }; label?: string }) {
  return (
    <div aria-label={label} role="region" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-warning/40 bg-warning/10 px-4 py-2 text-sm">
      <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden />
      <p className="min-w-0 flex-1">{text}</p>
      {link && (
        <Link href={link.href} className="font-medium text-primary underline-offset-4 hover:underline">
          {link.label}
        </Link>
      )}
    </div>
  )
}
