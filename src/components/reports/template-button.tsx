'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { createFromTemplate } from '@/features/reports/dashboard-actions'

/** "Tienila": makes the ready-made dashboard (maybe of one thing only) with its reports and opens it. */
export function TemplateButton({ templateKey, focus }: { templateKey: string; focus?: { param: string; value: string } }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <div className="space-y-1">
      <Button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await createFromTemplate(templateKey, focus)
            if (!r.ok) return setError(r.error)
            router.push(`/report/dashboard/${r.data.id}`)
          })
        }
      >
        {pending ? 'La preparo…' : 'Tienila tra le dashboard'}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
