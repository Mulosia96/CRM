'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { undoOperation } from '@/features/bulk-ops/actions'

export type Notice = { message: string; operationId?: string }

/** Message shown after a mass change, with "Annulla" when the change can be undone. */
export function UndoNotice({ notice, onClose }: { notice: Notice | null; onClose: () => void }) {
  const [result, setResult] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  if (!notice) return null
  return (
    <div role="status" className="fixed inset-x-4 bottom-20 z-50 mx-auto flex max-w-lg items-center gap-3 rounded-lg border bg-background p-3 shadow-lg md:bottom-6">
      <p className="flex-1 text-sm">{result ?? notice.message}</p>
      {notice.operationId && !result && (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const r = await undoOperation(notice.operationId!)
              if (!r.ok) setResult(r.error)
              else
                setResult(
                  r.data.skipped.length > 0
                    ? `Annullato. ${r.data.skipped.length} righe non sono state toccate perché modificate nel frattempo.`
                    : 'Annullato.',
                )
            })
          }
        >
          Annulla
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        aria-label="Chiudi"
        onClick={() => {
          setResult(null)
          onClose()
        }}
      >
        ✕
      </Button>
    </div>
  )
}
