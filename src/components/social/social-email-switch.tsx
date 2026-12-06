'use client'

import { useState, useTransition } from 'react'
import { Switch } from '@/components/ui/switch'
import { savePreferences } from '@/features/preferences/actions'

/** "Email quando è ora di pubblicare" (tappa 16, choice 4A): on by default, each person switches it off for themselves. */
export function SocialEmailSwitch({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border bg-card p-3">
      <div>
        <p id="social-email-label" className="text-sm font-medium">
          Email quando è ora di pubblicare
        </p>
        <p id="social-email-hint" className="text-sm text-muted-foreground">
          All’ora di un tuo post ti arriva anche un’email con il testo pronto. La notifica e l’attività nel CRM arrivano comunque.
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <Switch
        aria-labelledby="social-email-label"
        aria-describedby="social-email-hint"
        checked={on}
        disabled={pending}
        onCheckedChange={v => {
          setOn(v)
          setError(null)
          startTransition(async () => {
            const r = await savePreferences({ socialEmail: v })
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
