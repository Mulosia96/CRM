'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { exitFromAutomation } from '@/features/automations/actions'
import { formatDate } from '@/lib/format'
import { EnrollByHand } from './enroll-by-hand'

/** "Automazioni in corso" on a contact page: where the person is inside now, and how to take them out. */
export function AutomationsBox({
  contactId,
  enrollments,
  canExit,
  manual = [],
}: {
  contactId: string
  enrollments: { id: string; automationId: string; name: string; enteredAt: Date }[]
  canExit: boolean
  /** Automations switched on that start by hand (only for who can switch them on). */
  manual?: { id: string; name: string }[]
}) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <section className="space-y-2">
      <h2 className="font-medium">Automazioni in corso{enrollments.length > 0 && ` (${enrollments.length})`}</h2>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
        {enrollments.length === 0 && <li className="p-2 text-muted-foreground">In nessuna automazione.</li>}
        {enrollments.map(e => (
          <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 p-2">
            <Link href={`/automazioni/${e.automationId}`} className="min-w-0 truncate hover:underline">
              {e.name}
            </Link>
            <span className="text-muted-foreground">dal {formatDate(e.enteredAt)}</span>
            {canExit && (
              <button
                type="button"
                disabled={pending}
                className="w-full rounded-sm text-left underline outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                onClick={() =>
                  startTransition(async () => {
                    setError(null)
                    const r = await exitFromAutomation(e.id, contactId)
                    if (!r.ok) setError(r.error)
                  })
                }
              >
                Togli da questa automazione
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <EnrollByHand automations={manual} target={{ contactIds: [contactId] }} />
    </section>
  )
}
