'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createSiteKey, revokeSiteKey } from '@/features/sites/actions'
import { formatDateTime } from '@/lib/format'

type KeyRow = { id: string; name: string; prefix: string; createdAt: string; lastUsedAt: string | null; revokedAt: string | null }

/** `canManage` revokes keys; `canCreate` also needs orders and cash desk rights, because a key records sales and points. */
export function SiteKeysManager({ keys, canManage, canCreate }: { keys: KeyRow[]; canManage: boolean; canCreate: boolean }) {
  const [name, setName] = useState('')
  const [created, setCreated] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  return (
    <div className="space-y-6">
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {keys.length === 0 && <li className="p-3 text-sm text-muted-foreground">Nessuna chiave: nessun sito è collegato.</li>}
        {keys.map(k => (
          <li key={k.id} className="flex flex-wrap items-center gap-3 p-3">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{k.name}</span>
              <span className="block text-sm text-muted-foreground">
                <code>{k.prefix}…</code> · creata il {formatDateTime(k.createdAt)} ·{' '}
                {k.revokedAt
                  ? `revocata il ${formatDateTime(k.revokedAt)}`
                  : k.lastUsedAt
                    ? `usata l’ultima volta il ${formatDateTime(k.lastUsedAt)}`
                    : 'mai usata'}
              </span>
            </span>
            {canManage && !k.revokedAt && (
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => {
                  if (!confirm(`Revocare la chiave "${k.name}"? Il sito che la usa smetterà subito di funzionare con il CRM.`)) return
                  startTransition(async () => {
                    const r = await revokeSiteKey(k.id)
                    if (!r.ok) setError(r.error)
                  })
                }}
              >
                Revoca
              </Button>
            )}
          </li>
        ))}
      </ul>

      {created && (
        <div role="status" className="space-y-2 rounded-lg border border-warning/60 bg-warning/10 p-3 text-sm">
          <p className="font-medium">Ecco la nuova chiave. Non la vedrai più: incollala ora nel server del sito.</p>
          <code className="block break-all rounded-md border bg-background p-2">{created}</code>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(created)
              setCopied(true)
            }}
          >
            {copied ? 'Copiata' : 'Copia'}
          </Button>
        </div>
      )}

      {canCreate ? (
        <form
          className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4"
          onSubmit={e => {
            e.preventDefault()
            setError(null)
            setCopied(false)
            startTransition(async () => {
              const r = await createSiteKey(name)
              if (!r.ok) return setError(r.error)
              setCreated(r.data.key)
              setName('')
            })
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="key-name">Nome della chiave</Label>
            <Input id="key-name" value={name} onChange={e => setName(e.target.value)} placeholder="es. Sito della pizzeria" required />
          </div>
          <Button type="submit" disabled={pending}>
            Nuova chiave
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          Una chiave può registrare vendite e dare punti: per crearla il tuo ruolo deve poter modificare siti, ordini e cassa.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
