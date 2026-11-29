'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { fakePay } from '@/features/billing/actions'

const METHODS = [
  { key: 'card', label: 'Carta di credito o di debito' },
  { key: 'paypal', label: 'PayPal' },
  { key: 'sepa', label: 'Addebito sul conto (SEPA)' },
] as const

export function FakeCheckout({ plan, period, code }: { plan: 'base' | 'pro'; period: 'month' | 'year'; code: string | null }) {
  const router = useRouter()
  const [method, setMethod] = useState<(typeof METHODS)[number]['key']>('card')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <p>
        Piano <strong>{plan === 'pro' ? 'Pro' : 'Base'}</strong>, {period === 'year' ? 'annuale' : 'mensile'}
        {code && <> con il codice {code}</>}.
      </p>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Come vuoi pagare</legend>
        {METHODS.map(m => (
          <label key={m.key} className="flex items-center gap-2 text-sm">
            <input type="radio" name="method" value={m.key} checked={method === m.key} onChange={() => setMethod(m.key)} className="accent-primary" />
            {m.label}
          </label>
        ))}
      </fieldset>
      {method === 'sepa' && (
        <p className="text-sm text-muted-foreground">
          Con l’addebito sul conto il CRM si attiva subito; la banca conferma in qualche giorno (nel portale di prova: “Conferma l’addebito”).
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null)
              const r = await fakePay(plan, period, method)
              if (r.ok) router.push('/impostazioni/abbonamento?esito=pagato')
              else setError(r.error)
            })
          }
        >
          Paga (prova)
        </Button>
        <Button variant="outline" disabled={pending} onClick={() => router.push('/impostazioni/abbonamento?esito=annullato')}>
          Rifiuta il pagamento
        </Button>
      </div>
    </div>
  )
}
