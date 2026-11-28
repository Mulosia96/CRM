'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { unapproveIssue } from '@/features/automations/actions'

/** An approved issue of a newsletter: change it (it must be approved again) or take the approval away. */
export function IssueActions({ id, canApprove, canEdit }: { id: string; canApprove: boolean; canEdit: boolean }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-2">
        {canEdit && (
          <Button variant="outline" nativeButton={false} render={<Link href={`/campagne/${id}/modifica`} />}>
            Modifica
          </Button>
        )}
        {canApprove && (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await unapproveIssue(id)
                if (!r.ok) return setError(r.error)
                router.push(`/campagne/${id}/modifica`)
              })
            }
          >
            Togli l’approvazione
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
