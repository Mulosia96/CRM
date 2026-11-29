'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { acceptLegal } from '@/features/legal/actions'

export function AcceptForm() {
  const router = useRouter()
  const [checked, setChecked] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault()
        startTransition(async () => {
          const r = await acceptLegal()
          if (!r.ok) return setError(r.error)
          router.push('/inizio')
        })
      }}
    >
      <div className="flex items-start gap-2 text-sm">
        <input
          id="accept-legal"
          type="checkbox"
          required
          checked={checked}
          onChange={e => setChecked(e.target.checked)}
          className="mt-1 size-4 accent-primary"
        />
        <label htmlFor="accept-legal">Ho letto e accetto, per la mia attività, i documenti qui sopra.</label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={!checked || pending}>
        {pending ? 'Un momento…' : 'Accetto e continuo'}
      </Button>
    </form>
  )
}
