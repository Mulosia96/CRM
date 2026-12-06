'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'
import { Download, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  addContractFile,
  cancelContract,
  contractFileUrl,
  deleteContract,
  deleteContractFile,
  renewContract,
  reopenContract,
} from '@/features/contracts/actions'

/** The buttons of a contract (choice 4B: the renewal is one click, never automatic). */
export function ContractActions({
  id,
  title,
  status,
  renewTo,
  today,
  canEdit,
  canDelete,
}: {
  id: string
  title: string
  status: 'draft' | 'active' | 'expired' | 'cancelled'
  /** The new end after "Rinnova", already formatted; null when there is nothing to renew. */
  renewTo: string | null
  today: string
  canEdit: boolean
  canDelete: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [on, setOn] = useState(today)
  const [reason, setReason] = useState('')

  const run = (f: () => Promise<{ ok: boolean; error?: string }>, message: string, after?: () => void) =>
    startTransition(async () => {
      setError(null)
      setDone(null)
      const r = await f()
      if (!r.ok) return setError(r.error ?? 'Non è andata')
      setDone(message)
      after?.()
      router.refresh()
    })

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {canEdit && renewTo && (status === 'active' || status === 'expired') && (
          <Button type="button" size="sm" disabled={pending} onClick={() => run(() => renewContract(id), `Rinnovato fino al ${renewTo}`)}>
            Rinnova fino al {renewTo}
          </Button>
        )}
        {canEdit && status === 'active' && (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setCancelOpen(true)}>
            Disdici
          </Button>
        )}
        {canEdit && status === 'cancelled' && (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => reopenContract(id), 'La disdetta è annullata')}>
            Annulla la disdetta
          </Button>
        )}
        {canDelete && (
          <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setDeleteOpen(true)}>
            Elimina
          </Button>
        )}
      </div>
      <p role="status" className="text-sm">
        {done}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Disdici il contratto</DialogTitle>
            <DialogDescription>“{title}” resta valido fino alla sua fine, poi non si rinnova. Il CRM non manda più avvisi.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="ct-cancel-on">Disdetto il</Label>
            <Input id="ct-cancel-on" type="date" value={on} onChange={e => setOn(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ct-cancel-reason">Motivo (facoltativo)</Label>
            <Textarea id="ct-cancel-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} rows={2} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setCancelOpen(false)}>
              Lascia stare
            </Button>
            <Button
              type="button"
              disabled={pending || !on}
              onClick={() =>
                run(
                  () => cancelContract(id, { on, reason: reason || null }),
                  'Contratto disdetto',
                  () => setCancelOpen(false),
                )
              }
            >
              Disdici
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Eliminare il contratto?</DialogTitle>
            <DialogDescription>
              “{title}” sparisce con i suoi file e la sua storia. Se è solo finito o disdetto, meglio tenerlo: resta nei report.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDeleteOpen(false)}>
              Lascia stare
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const r = await deleteContract(id)
                  if (!r.ok) return setError(r.error)
                  router.push('/contratti')
                })
              }
            >
              Elimina
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const size = (b: number) =>
  b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toLocaleString('it-IT', { maximumFractionDigits: 1 })} MB`

/** The private files of a contract: the signed PDF, scans. Opened with a short link, never public. */
export function ContractFiles({
  contractId,
  files,
  canEdit,
  max,
}: {
  contractId: string
  files: { id: string; name: string; size: number }[]
  canEdit: boolean
  max: number
}) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const upload = (file: File) =>
    startTransition(async () => {
      setError(null)
      const data = new FormData()
      data.set('file', file)
      const r = await addContractFile(contractId, data)
      if (input.current) input.current.value = ''
      if (!r.ok) return setError(r.error)
      router.refresh()
    })

  return (
    <div className="space-y-2">
      <ul className="divide-y rounded-lg border text-sm">
        {files.length === 0 && <li className="p-2 text-muted-foreground">Nessun file. Aggiungi il contratto firmato in PDF o una foto.</li>}
        {files.map(f => (
          <li key={f.id} className="flex items-center justify-between gap-2 p-2">
            <span className="min-w-0">
              <span className="block truncate">{f.name}</span>
              <span className="text-xs text-muted-foreground">{size(f.size)}</span>
            </span>
            <span className="flex shrink-0 gap-1">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={`Scarica ${f.name}`}
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const r = await contractFileUrl(f.id)
                    if (!r.ok) return setError(r.error)
                    window.location.assign(r.data.url)
                  })
                }
              >
                <Download aria-hidden />
              </Button>
              {canEdit && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={`Togli ${f.name}`}
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await deleteContractFile(contractId, f.id)
                      if (!r.ok) return setError(r.error)
                      router.refresh()
                    })
                  }
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {canEdit && files.length < max && (
        <div>
          <Label htmlFor="ct-file" className="sr-only">
            Aggiungi un file
          </Label>
          <input
            ref={input}
            id="ct-file"
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={e => e.target.files?.[0] && upload(e.target.files[0])}
          />
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => input.current?.click()}>
            <Upload aria-hidden />
            {pending ? 'Carico…' : 'Aggiungi un file'}
          </Button>
          <p className="mt-1 text-xs text-muted-foreground">PDF o immagini, fino a 10 MB l’uno e {max} file per contratto.</p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
