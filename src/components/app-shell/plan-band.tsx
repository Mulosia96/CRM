import Link from 'next/link'
import { TriangleAlert } from 'lucide-react'

/**
 * The band on top of every page (plan tappa 8, Task 5): the owner reads what is happening with the plan and has the
 * button; the others only learn that the CRM is in read-only.
 */
export function PlanBand({ text, owner }: { text: string; owner: boolean }) {
  return (
    <div
      aria-label="Avviso sull’abbonamento"
      role="region"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-warning/40 bg-warning/10 px-4 py-2 text-sm"
    >
      <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden />
      <p className="min-w-0 flex-1">{text}</p>
      {owner && (
        <Link href="/impostazioni/abbonamento" className="font-medium text-primary underline-offset-4 hover:underline">
          Apri l’abbonamento
        </Link>
      )}
    </div>
  )
}
