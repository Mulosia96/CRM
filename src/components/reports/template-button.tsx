'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { createFromTemplate } from '@/features/reports/dashboard-actions'

/** "Usa questa": makes the ready-made dashboard with its reports and opens it. */
export function TemplateButton({ templateKey, name }: { templateKey: string; name: string }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={`Usa la dashboard pronta ${name}`}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await createFromTemplate(templateKey)
            if (!r.ok) return setError(r.error)
            router.push(`/report/dashboard/${r.data.id}`)
          })
        }
      >
        {pending ? 'La preparo…' : 'Usa questa'}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
