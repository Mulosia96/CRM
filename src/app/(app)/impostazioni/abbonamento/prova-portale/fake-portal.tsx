'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { fakePortalAction } from '@/features/billing/actions'
import type { FakePortalAction } from '@/features/billing/fake'

export function FakePortal({ plan, period, cancelled, pending }: { plan: 'base' | 'pro'; period: 'month' | 'year'; cancelled: boolean; pending: boolean }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, start] = useTransition()
  const run = (a: FakePortalAction, done: string) =>
    start(async () => {
      setMsg(null)
      const r = await fakePortalAction(a)
      setMsg(r.ok ? { ok: true, text: done } : { ok: false, text: r.error })
    })
  const other = plan === 'pro' ? 'base' : 'pro'
  const otherPeriod = period === 'month' ? 'year' : 'month'
  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">Quello che fa il titolare</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => run({ kind: 'change', plan: other, period }, 'Piano cambiato')}>
            Passa al {other === 'pro' ? 'Pro' : 'Base'}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => run({ kind: 'change', plan, period: otherPeriod }, 'Periodo cambiato')}>
            Passa al {otherPeriod === 'year' ? 'pagamento annuale' : 'pagamento mensile'}
          </Button>
          {cancelled ? (
            <Button variant="outline" disabled={busy} onClick={() => run({ kind: 'resume' }, 'Disdetta annullata')}>
              Annulla la disdetta
            </Button>
          ) : (
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => run({ kind: 'cancel' }, 'Disdetta registrata: il CRM resta attivo fino a fine periodo')}
            >
              Disdici a fine periodo
            </Button>
          )}
        </div>
      </section>
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">Quello che farebbe Stripe più avanti</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => run({ kind: 'renewal_ok' }, 'Rinnovo pagato')}>
            Rinnovo pagato
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => run({ kind: 'renewal_failed' }, 'Rinnovo non riuscito: Stripe riproverà')}>
            Rinnovo non riuscito
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => run({ kind: 'give_up' }, 'Stripe ha smesso di riprovare: sola lettura')}>
            Stripe smette di riprovare
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => run({ kind: 'end' }, 'Abbonamento finito')}>
            Fine dell’abbonamento
          </Button>
          {pending && (
            <Button variant="outline" disabled={busy} onClick={() => run({ kind: 'sepa_confirmed' }, 'Addebito confermato dalla banca')}>
              Conferma l’addebito
            </Button>
          )}
        </div>
      </section>
      {msg && (
        <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? '' : 'text-destructive'}`}>
          {msg.text}
        </p>
      )}
    </div>
  )
}
