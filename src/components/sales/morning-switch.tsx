'use client'

import { useState, useTransition } from 'react'
import { Switch } from '@/components/ui/switch'
import { savePreferences } from '@/features/preferences/actions'

/** "Email del mattino": on by default, each person switches it off for themselves. */
export function MorningSwitch({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border bg-card p-3">
      <div>
        <p id="morning-email-label" className="text-sm font-medium">
          Email del mattino
        </p>
        <p id="morning-email-hint" className="text-sm text-muted-foreground">
          Alle 8 ti arriva l’elenco dei promemoria di oggi e di quelli in ritardo. Se non hai niente da fare, nessuna email.
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <Switch
        // Base UI moves the id to its hidden input, so the name goes on the button itself.
        aria-label="Email del mattino"
        aria-describedby="morning-email-hint"
        checked={on}
        disabled={pending}
        onCheckedChange={v => {
          setOn(v)
          setError(null)
          startTransition(async () => {
            const r = await savePreferences({ morningEmail: v })
            if (!r.ok) {
              setOn(!v)
              setError(r.error)
            }
          })
        }}
      />
    </div>
  )
}
