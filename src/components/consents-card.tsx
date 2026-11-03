'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { erasePerson, exportPerson, recordConsent } from '@/features/gdpr/actions'
import type { ConsentPurpose, ConsentState } from '@/features/gdpr/consents'
import { formatDateTime } from '@/lib/format'

const PURPOSES: { key: ConsentPurpose; label: string }[] = [
  { key: 'email_marketing', label: 'Email promozionali' },
  { key: 'loyalty_profiling', label: 'Profilazione per la fedeltà' },
]

const STATUS_LABEL = { granted: 'Dato', revoked: 'Revocato', unknown: 'Non indicato' } as const

type Props = { contactId: string; consents: Record<ConsentPurpose, ConsentState>; canErase: boolean; readOnly?: boolean }

/** "Privacy" box on the person page: consents, data export, permanent erasure. */
export function ConsentsCard({ contactId, consents, canErase, readOnly = false }: Props) {
  const router = useRouter()
  const [source, setSource] = useState('Raccolto di persona')
  const [confirmText, setConfirmText] = useState('')
  const [showErase, setShowErase] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function change(purpose: ConsentPurpose, status: 'granted' | 'revoked') {
    setMessage(null)
    startTransition(async () => {
      const r = await recordConsent(contactId, purpose, status, source)
      if (!r.ok) setMessage(r.error)
      else router.refresh()
    })
  }

  return (
    <section className="space-y-3">
      <h2 className="font-medium">Privacy</h2>
      <ul className="space-y-2">
        {PURPOSES.map(p => {
          const c = consents[p.key]
          return (
            <li key={p.key} className="rounded-lg border p-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{p.label}</span>
                <span className={c.status === 'granted' ? 'text-success' : 'text-muted-foreground'}>{STATUS_LABEL[c.status]}</span>
              </div>
              {c.recordedAt && (
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(c.recordedAt)} · {c.source}
                </p>
              )}
              {!readOnly && (
                <div className="mt-1 flex gap-1">
                  {c.status !== 'granted' && (
                    <Button size="sm" variant="outline" disabled={pending} onClick={() => change(p.key, 'granted')}>
                      Registra consenso
                    </Button>
                  )}
                  {c.status === 'granted' && (
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => change(p.key, 'revoked')}>
                      Registra revoca
                    </Button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {!readOnly && <Input aria-label="Come è stato raccolto" className="h-8" value={source} onChange={e => setSource(e.target.value)} />}
      <div className="flex flex-wrap gap-2 border-t pt-3">
        {!readOnly && (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await exportPerson(contactId)
                if (!r.ok) return setMessage(r.error)
                const url = URL.createObjectURL(new Blob([r.data.json], { type: 'application/json' }))
                const a = document.createElement('a')
                a.href = url
                a.download = r.data.filename
                a.click()
                URL.revokeObjectURL(url)
              })
            }
          >
            Esporta i dati di questa persona
          </Button>
        )}
        {canErase && (
          <Button size="sm" variant="destructive" onClick={() => setShowErase(!showErase)}>
            Elimina definitivamente
          </Button>
        )}
      </div>
      {showErase && (
        <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <p>
            Cancella subito e per sempre la persona e tutto quello che la riguarda (note, etichette, consensi). <strong>Non si può annullare.</strong> Si usa
            quando la persona chiede di essere dimenticata.
          </p>
          <Input aria-label="Scrivi ELIMINA per confermare" placeholder="Scrivi ELIMINA" value={confirmText} onChange={e => setConfirmText(e.target.value)} />
          <Button
            size="sm"
            variant="destructive"
            disabled={confirmText !== 'ELIMINA' || pending}
            onClick={() =>
              startTransition(async () => {
                const r = await erasePerson(contactId)
                if (!r.ok) return setMessage(r.error)
                router.push('/contatti')
              })
            }
          >
            Conferma eliminazione definitiva
          </Button>
        </div>
      )}
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </section>
  )
}
