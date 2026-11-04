'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import type { EventPersonStatus } from '@/db/schema'
import { removeEventPerson, setEventPerson } from '@/features/events/actions'
import { cn } from '@/lib/utils'

const STATUSES: { value: EventPersonStatus; label: string }[] = [
  { value: 'invited', label: 'Invitato' },
  { value: 'registered', label: 'Iscritto' },
  { value: 'present', label: 'Presente' },
]

type Person = { contactId: string; name: string; email: string | null; phone: string | null; status: EventPersonStatus }

/** The people of the event, each with its status changed in one tap. */
export function EventPeople({ eventId, people, canEdit }: { eventId: string; people: Person[]; canEdit: boolean }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      const r = await fn()
      setError(r.ok ? null : (r.error ?? 'Qualcosa non ha funzionato'))
      router.refresh()
    })

  return (
    <div className="space-y-2">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <ul aria-label="Persone dell’evento" className="divide-y border-y">
        {people.map(p => (
          <li key={p.contactId} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <Link href={`/contatti/${p.contactId}`} className="font-medium hover:underline">
                {p.name}
              </Link>
              <span className="block text-muted-foreground">{[p.phone, p.email].filter(Boolean).join(' · ')}</span>
            </div>
            {canEdit ? (
              <div role="group" aria-label={`Stato di ${p.name}`} className="flex overflow-hidden rounded-md border">
                {STATUSES.map(s => (
                  <button
                    key={s.value}
                    type="button"
                    aria-pressed={p.status === s.value}
                    disabled={pending}
                    onClick={() => p.status !== s.value && run(() => setEventPerson(eventId, p.contactId, s.value))}
                    className={cn('px-3 py-1.5 text-sm not-first:border-l', p.status === s.value ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            ) : (
              <span>{STATUSES.find(s => s.value === p.status)?.label}</span>
            )}
            {canEdit && (
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                aria-label={`Togli ${p.name} dall’evento`}
                onClick={() => run(() => removeEventPerson(eventId, p.contactId))}
              >
                Togli
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
