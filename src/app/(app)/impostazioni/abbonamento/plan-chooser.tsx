'use client'

import { useState, useTransition } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { BillingPeriod, PlanKey } from '@/db/schema'
import { choosePlan, openBillingPortal } from '@/features/billing/actions'
import type { PlanOffer } from '@/features/billing/service'
import { formatEuro } from '@/lib/money'

const n = (v: number) => v.toLocaleString('it-IT')

function features(p: PlanOffer): string[] {
  const l = p.limits
  return [
    l.users ? `Fino a ${n(l.users)} utenti` : 'Utenti senza limite',
    l.contacts ? `Fino a ${n(l.contacts)} contatti` : 'Contatti senza limite',
    l.emailsMonth ? `${n(l.emailsMonth)} email al mese` : 'Email senza limite',
    l.automations ? 'Automazioni' : 'Senza automazioni',
  ]
}

/** Base and Pro side by side, monthly or yearly, prices without VAT (plan tappa 8, Task 3). */
export function PlanChooser({
  plans,
  current,
  reactivate = false,
  hasPayment,
  fake,
}: {
  plans: PlanOffer[]
  current: { plan: PlanKey; period: BillingPeriod } | null
  /** Cancelled, before the deletion: a new plan starts again from where the account was. */
  reactivate?: boolean
  hasPayment: boolean
  fake: boolean
}) {
  const [period, setPeriod] = useState<BillingPeriod>(current?.period ?? 'month')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function pick(plan: PlanKey) {
    setError(null)
    start(async () => {
      // With a subscription already paid, plan changes go through the portal (Stripe prorates them).
      const r = hasPayment && current ? await openBillingPortal() : await choosePlan(plan, period, code || null)
      if (r.ok) window.location.assign(r.data.url)
      else setError(r.error)
    })
  }

  return (
    <section aria-labelledby="plans-title" className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="plans-title" className="font-semibold">
          {current ? 'Cambia piano' : reactivate ? 'Riattiva l’abbonamento' : 'Scegli un piano'}
        </h2>
        <div role="radiogroup" aria-label="Come pagare" className="flex rounded-lg border p-0.5 text-sm">
          {(['month', 'year'] as const).map(p => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={period === p}
              onClick={() => setPeriod(p)}
              className={`rounded-md px-3 py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring ${period === p ? 'bg-primary text-primary-foreground' : ''}`}
            >
              {p === 'month' ? 'Mensile' : 'Annuale, 2 mesi gratis'}
            </button>
          ))}
        </div>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {plans.map(p => {
          const isCurrent = current?.plan === p.key && current.period === period
          const price = period === 'month' ? p.monthlyCents : p.yearlyCents
          return (
            <li key={p.key} className={`flex flex-col gap-3 rounded-xl border p-4 ${isCurrent ? 'border-primary' : ''}`}>
              <div>
                <h3 className="font-semibold">{p.name}</h3>
                <p className="text-2xl font-semibold tabular-nums">
                  {formatEuro(price)}
                  <span className="text-sm font-normal text-muted-foreground"> {period === 'month' ? 'al mese' : 'all’anno'} + IVA</span>
                </p>
              </div>
              <ul className="space-y-1 text-sm">
                {features(p).map(f => (
                  <li key={f} className="flex items-center gap-2">
                    <Check className="size-4 text-primary" aria-hidden />
                    {f}
                  </li>
                ))}
              </ul>
              <Button className="mt-auto" disabled={pending || isCurrent} variant={isCurrent ? 'outline' : 'default'} onClick={() => pick(p.key)}>
                {isCurrent ? 'Il tuo piano' : `Scegli ${p.name}`}
              </Button>
            </li>
          )
        })}
      </ul>
      {!(hasPayment && current) && (
        <div className="max-w-xs space-y-1">
          <Label htmlFor="promo">Codice sconto (se ne hai uno)</Label>
          <Input id="promo" value={code} onChange={e => setCode(e.target.value)} autoComplete="off" />
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        Paghi con carta, PayPal o addebito sul conto (SEPA). {fake && 'In questa versione di prova il pagamento è finto: nessun addebito.'}
      </p>
    </section>
  )
}
