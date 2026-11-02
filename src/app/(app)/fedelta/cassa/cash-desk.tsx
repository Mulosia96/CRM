'use client'

import { useEffect, useState, useTransition } from 'react'
import { Cake, Gift, Search, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { findContacts } from '@/features/contacts/actions'
import { birthdayGift, createDeskCustomer, enroll, getDeskCustomer, redeem } from '@/features/loyalty/actions'
import type { DeskCustomer } from '@/features/loyalty/desk'
import { LEVEL_LABEL } from '@/features/loyalty/rules'
import { createOrder } from '@/features/orders/actions'
import { parseEuroToCents } from '@/lib/money'
import { cn } from '@/lib/utils'

const big = 'h-12 text-base'

function BirthdayLine({ state }: { state: DeskCustomer['status']['birthdayState'] }) {
  const text: Record<string, string> = {
    none: 'Compleanno non registrato',
    available: 'Regalo di compleanno disponibile!',
    used: 'Regalo di compleanno già usato quest’anno',
    'too-new': `Regalo di compleanno tra ${state.days} giorni (data appena inserita)`,
    wait: `Regalo di compleanno tra ${state.days} giorni`,
  }
  return <p className={cn('text-sm', state.state === 'available' ? 'font-medium text-primary' : 'text-muted-foreground')}>{text[state.state]}</p>
}

export function CashDesk() {
  const [q, setQ] = useState('')
  const [matches, setMatches] = useState<{ id: string; label: string }[]>([])
  const [customer, setCustomer] = useState<DeskCustomer | null>(null)
  const [creating, setCreating] = useState(false)
  const [amount, setAmount] = useState('')
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const [form, setForm] = useState({ firstName: '', phone: '', email: '', loyaltyConsent: false, emailConsent: false })

  useEffect(() => {
    if (q.trim().length < 2) return
    const id = setTimeout(async () => {
      const r = await findContacts(q)
      if (r.ok) setMatches(r.data)
    }, 200)
    return () => clearTimeout(id)
  }, [q])

  function open(id: string, note?: { kind: 'ok' | 'error'; text: string }) {
    startTransition(async () => {
      const r = await getDeskCustomer(id)
      if (!r.ok) return setMessage({ kind: 'error', text: r.error })
      setCustomer(r.data)
      setCreating(false)
      setQ('')
      setMatches([])
      setMessage(note ?? null)
    })
  }

  function act(fn: () => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>, okText: (data: never) => string) {
    if (!customer) return
    setMessage(null)
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) return setMessage({ kind: 'error', text: r.error })
      const fresh = await getDeskCustomer(customer.id)
      if (fresh.ok) setCustomer(fresh.data)
      setMessage({ kind: 'ok', text: okText(r.data as never) })
    })
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      {!customer && !creating && (
        <section className="space-y-3">
          <Label htmlFor="desk-search" className="text-base">
            Telefono o nome
          </Label>
          <div className="relative">
            <Search className="absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input id="desk-search" inputMode="search" autoFocus className={cn(big, 'pl-10')} value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <ul className="space-y-2">
            {q.trim().length >= 2 && matches.length === 0 && <li className="text-sm text-muted-foreground">Nessun cliente trovato.</li>}
            {matches.map(m => (
              <li key={m.id}>
                <Button variant="outline" className={cn(big, 'w-full justify-start')} onClick={() => open(m.id)}>
                  {m.label}
                </Button>
              </li>
            ))}
          </ul>
          <Button variant="secondary" className={cn(big, 'w-full')} onClick={() => setCreating(true)}>
            <UserPlus aria-hidden />
            Nuovo cliente
          </Button>
        </section>
      )}

      {creating && (
        <form
          className="space-y-3"
          onSubmit={e => {
            e.preventDefault()
            setMessage(null)
            startTransition(async () => {
              const r = await createDeskCustomer(form)
              if (!r.ok) return setMessage({ kind: 'error', text: r.error })
              setForm({ firstName: '', phone: '', email: '', loyaltyConsent: false, emailConsent: false })
              open(r.data.id, { kind: 'ok', text: 'Cliente creato e iscritto alla raccolta punti.' })
            })
          }}
        >
          <h2 className="text-lg font-semibold">Nuovo cliente</h2>
          <div className="space-y-2">
            <Label htmlFor="new-name">Nome</Label>
            <Input id="new-name" className={big} value={form.firstName} onChange={e => setForm({ ...form, firstName: e.target.value })} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-phone">Telefono</Label>
            <Input id="new-phone" type="tel" className={big} value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-email">Email (facoltativa)</Label>
            <Input id="new-email" type="email" className={big} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
          </div>
          <label className="flex items-start gap-3 rounded-lg border bg-card p-3 text-sm">
            <Checkbox
              checked={form.loyaltyConsent}
              onCheckedChange={v => setForm({ ...form, loyaltyConsent: v })}
              className="mt-0.5"
              aria-label="Acconsente alla raccolta punti"
            />
            <span>Acconsente alla raccolta punti (obbligatorio per iscriverlo)</span>
          </label>
          <label className="flex items-start gap-3 rounded-lg border bg-card p-3 text-sm">
            <Checkbox
              checked={form.emailConsent}
              onCheckedChange={v => setForm({ ...form, emailConsent: v })}
              className="mt-0.5"
              aria-label="Acconsente alle email promozionali"
            />
            <span>Acconsente a ricevere email promozionali</span>
          </label>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" className={big} onClick={() => setCreating(false)}>
              Indietro
            </Button>
            <Button type="submit" className={cn(big, 'flex-1')} disabled={pending}>
              Crea e iscrivi
            </Button>
          </div>
        </form>
      )}

      {customer && (
        <section className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">{customer.name}</h2>
              <p className="text-sm text-muted-foreground">
                {customer.status.enrolled ? `Livello ${LEVEL_LABEL[customer.status.level]}` : 'Non iscritto alla raccolta punti'}
              </p>
            </div>
            <Button variant="ghost" className="h-11" onClick={() => setCustomer(null)}>
              Cambia cliente
            </Button>
          </div>

          {customer.status.enrolled ? (
            <>
              <div className="rounded-lg border p-4 text-center">
                <p className="text-3xl font-semibold">{customer.status.points} punti</p>
                {customer.status.pendingPoints > 0 && (
                  <p className="text-sm text-muted-foreground">+{customer.status.pendingPoints} in arrivo con ordini da ritirare</p>
                )}
                <BirthdayLine state={customer.status.birthdayState} />
              </div>

              <form
                className="space-y-2"
                onSubmit={e => {
                  e.preventDefault()
                  const cents = parseEuroToCents(amount)
                  if (cents === null || cents === 0) return setMessage({ kind: 'error', text: 'Scrivi l’importo speso, per esempio 12,50' })
                  act(
                    async () => {
                      const r = await createOrder({ contactId: customer.id, channel: 'banco', totalCents: cents, status: 'completed' })
                      if (r.ok) setAmount('')
                      return r
                    },
                    (data: { pointsExpected: number }) => `+${data.pointsExpected} punti`,
                  )
                }}
              >
                <Label htmlFor="desk-amount">Importo speso</Label>
                <div className="flex gap-2">
                  <Input id="desk-amount" inputMode="decimal" className={big} placeholder="12,50" value={amount} onChange={e => setAmount(e.target.value)} />
                  <Button type="submit" className={big} disabled={pending}>
                    Registra acquisto
                  </Button>
                </div>
              </form>

              <div className="space-y-2">
                <h3 className="font-medium">Premi</h3>
                {customer.status.rewards.length === 0 && (
                  <p className="text-sm text-muted-foreground">Nessun premio: aggiungili nelle impostazioni della fedeltà.</p>
                )}
                {customer.status.rewards.map(r => (
                  <Button
                    key={r.id}
                    variant={r.affordable ? 'outline' : 'ghost'}
                    className={cn(big, 'w-full justify-between')}
                    disabled={!r.affordable || pending}
                    onClick={() =>
                      act(
                        () => redeem(customer.id, r.id),
                        () => `Premio "${r.name}" riscattato`,
                      )
                    }
                  >
                    <span className="flex items-center gap-2">
                      <Gift className="size-4" aria-hidden />
                      Riscatta {r.name}
                    </span>
                    <span>{r.cost} punti</span>
                  </Button>
                ))}
                {customer.status.birthdayState.state === 'available' && (
                  <Button
                    className={cn(big, 'w-full')}
                    disabled={pending}
                    onClick={() =>
                      act(
                        () => birthdayGift(customer.id),
                        (d: { rewardName: string }) => `Regalo di compleanno: ${d.rewardName}`,
                      )
                    }
                  >
                    <Cake aria-hidden />
                    Regalo di compleanno
                  </Button>
                )}
              </div>
            </>
          ) : (
            <Button
              className={cn(big, 'w-full')}
              disabled={pending}
              onClick={() => {
                if (!confirm(`${customer.name} acconsente alla raccolta punti?`)) return
                act(
                  () => enroll(customer.id, 'Raccolto alla cassa'),
                  () => 'Iscritto alla raccolta punti',
                )
              }}
            >
              Iscrivi alla raccolta punti
            </Button>
          )}
        </section>
      )}

      {message && (
        <p
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={cn('rounded-md p-3 text-center text-base', message.kind === 'error' ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 font-medium')}
        >
          {message.text}
        </p>
      )}
    </div>
  )
}
