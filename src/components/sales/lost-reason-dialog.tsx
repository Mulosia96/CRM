'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

/** Asked when a deal goes to a "lost" stage: a suggested reason or a free text. */
export function LostReasonDialog({
  open,
  title,
  reasons,
  pending,
  onCancel,
  onConfirm,
}: {
  open: boolean
  title: string
  reasons: string[]
  pending: boolean
  onCancel: () => void
  onConfirm: (reason: string) => void
}) {
  const [choice, setChoice] = useState(reasons[0] ?? '')
  const [other, setOther] = useState('')
  const reason = choice === '__other' ? other.trim() : choice
  return (
    <Dialog open={open} onOpenChange={o => !o && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Perché è persa?</DialogTitle>
          <DialogDescription>“{title}”. Il motivo serve ai report per capire dove si perdono le vendite.</DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-2">
          <legend className="sr-only">Motivo</legend>
          {[...reasons, '__other'].map(r => (
            <label key={r} className="flex items-center gap-2 text-sm">
              <input type="radio" name="lost-reason" value={r} checked={choice === r} onChange={() => setChoice(r)} />
              {r === '__other' ? 'Un altro motivo' : r}
            </label>
          ))}
        </fieldset>
        {choice === '__other' && (
          <div className="space-y-1.5">
            <Label htmlFor="lost-other">Scrivi il motivo</Label>
            <Textarea id="lost-other" value={other} onChange={e => setOther(e.target.value)} maxLength={300} rows={2} />
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Annulla
          </Button>
          <Button type="button" disabled={pending || !reason} onClick={() => onConfirm(reason)}>
            Segna come persa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
