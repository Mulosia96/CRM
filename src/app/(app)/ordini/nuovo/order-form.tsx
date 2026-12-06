'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { findContacts } from '@/features/contacts/actions'
import { createOrder } from '@/features/orders/actions'
import { findProducts } from '@/features/products/actions'
import type { ProductChoice } from '@/features/products/service'
import { CHANNEL_LABEL, CHANNELS } from '@/features/orders/schema'
import { formatEuro, parseEuroToCents } from '@/lib/money'

type Line = { productId: string | null; name: string; quantity: string; price: string }
type Customer = { id: string; label: string }

/** New order typed in the CRM: by total or by lines; completed at once unless "da ritirare". */
export function OrderForm({ initialCustomer }: { initialCustomer: Customer | null }) {
  const router = useRouter()
  const [customer, setCustomer] = useState<Customer | null>(initialCustomer)
  const [q, setQ] = useState('')
  const [matches, setMatches] = useState<Customer[]>([])
  const [channel, setChannel] = useState<(typeof CHANNELS)[number]>('banco')
  const [amount, setAmount] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [pendingPickup, setPendingPickup] = useState(false)
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (q.trim().length < 2) return
    const id = setTimeout(async () => {
      const r = await findContacts(q)
      if (r.ok) setMatches(r.data)
    }, 200)
    return () => clearTimeout(id)
  }, [q])

  const parsedLines = lines.map(l => ({ productId: l.productId, name: l.name, quantity: Number(l.quantity) || 0, unitPriceCents: parseEuroToCents(l.price) }))
  const linesTotal = parsedLines.reduce((s, l) => s + l.quantity * (l.unitPriceCents ?? 0), 0)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    let payload: { totalCents?: number; lines?: { productId: string | null; name: string; quantity: number; unitPriceCents: number }[] }
    if (lines.length > 0) {
      if (parsedLines.some(l => l.unitPriceCents === null)) return setError('Controlla i prezzi delle righe, per esempio 4,50')
      payload = { lines: parsedLines.map(l => ({ ...l, unitPriceCents: l.unitPriceCents! })) }
    } else {
      const cents = parseEuroToCents(amount)
      if (cents === null) return setError('Scrivi l’importo, per esempio 12,50')
      payload = { totalCents: cents }
    }
    startTransition(async () => {
      const r = await createOrder({ ...payload, contactId: customer?.id, channel, notes, status: pendingPickup ? 'pending' : 'completed' })
      if (!r.ok) return setError(r.error)
      router.push(`/ordini/${r.data.id}`)
    })
  }

  return (
    <form onSubmit={submit} className="max-w-xl space-y-4">
      <div className="space-y-2">
        <Label htmlFor="order-customer">Cliente</Label>
        {customer ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border bg-card p-2 text-sm">
            <span className="truncate">{customer.label}</span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setCustomer(null)}>
              Cambia
            </Button>
          </div>
        ) : (
          <>
            <Input id="order-customer" placeholder="Cerca per nome o telefono (facoltativo)" value={q} onChange={e => setQ(e.target.value)} />
            {q.trim().length >= 2 && (
              <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                {matches.length === 0 && <li className="p-2 text-sm text-muted-foreground">Nessun cliente trovato.</li>}
                {matches.map(m => (
                  <li key={m.id}>
                    <button
                      type="button"
                      className="w-full p-2 text-left text-sm hover:bg-muted"
                      onClick={() => {
                        setCustomer(m)
                        setQ('')
                        setMatches([])
                      }}
                    >
                      {m.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="order-channel">Canale</Label>
        <select
          id="order-channel"
          className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm"
          value={channel}
          onChange={e => setChannel(e.target.value as typeof channel)}
        >
          {CHANNELS.map(c => (
            <option key={c} value={c}>
              {CHANNEL_LABEL[c]}
            </option>
          ))}
        </select>
      </div>

      {lines.length === 0 ? (
        <div className="space-y-2">
          <Label htmlFor="order-amount">Importo</Label>
          <Input id="order-amount" inputMode="decimal" placeholder="12,50" value={amount} onChange={e => setAmount(e.target.value)} />
        </div>
      ) : (
        <div className="space-y-2">
          <h2 className="text-sm font-medium">Righe</h2>
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-[1fr_4rem_6rem_auto] gap-2">
              <Input
                aria-label={`Prodotto riga ${i + 1}`}
                placeholder="Prodotto"
                value={l.name}
                onChange={e => setLines(lines.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              />
              <Input
                aria-label={`Quantità riga ${i + 1}`}
                inputMode="numeric"
                value={l.quantity}
                onChange={e => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))}
              />
              <Input
                aria-label={`Prezzo riga ${i + 1}`}
                inputMode="decimal"
                placeholder="4,50"
                value={l.price}
                onChange={e => setLines(lines.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))}
              />
              <Button type="button" variant="ghost" size="icon" aria-label={`Togli riga ${i + 1}`} onClick={() => setLines(lines.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden />
              </Button>
            </div>
          ))}
          <p className="text-sm">
            Totale: <strong>{formatEuro(linesTotal)}</strong>
          </p>
        </div>
      )}
      <ProductPicker
        onPick={p => setLines([...lines, { productId: p.id, name: p.name, quantity: '1', price: (p.unitPriceCents / 100).toLocaleString('it-IT', { minimumFractionDigits: 2 }) }])}
      />
      <Button type="button" variant="outline" size="sm" onClick={() => setLines([...lines, { productId: null, name: '', quantity: '1', price: '' }])}>
        <Plus aria-hidden />
        Aggiungi riga scritta a mano
      </Button>

      <label className="flex items-start gap-3 text-sm">
        <Checkbox checked={pendingPickup} onCheckedChange={v => setPendingPickup(v)} className="mt-0.5" aria-label="Da ritirare" />
        <span>Da ritirare: i punti arrivano quando segni l’ordine come completato</span>
      </label>

      <div className="space-y-2">
        <Label htmlFor="order-notes">Note</Label>
        <Textarea id="order-notes" value={notes} onChange={e => setNotes(e.target.value)} />
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        Salva ordine
      </Button>
    </form>
  )
}

/** Products of the catalogue (tappa 10, Task 4): a pick adds a line with name and price already written. */
function ProductPicker({ onPick }: { onPick: (p: ProductChoice) => void }) {
  const [q, setQ] = useState('')
  const [matches, setMatches] = useState<ProductChoice[]>([])
  useEffect(() => {
    const t = setTimeout(async () => setMatches(q.trim().length >= 2 ? await findProducts(q) : []), 200)
    return () => clearTimeout(t)
  }, [q])
  return (
    <div className="space-y-2">
      <Label htmlFor="order-product">Aggiungi un prodotto</Label>
      <Input id="order-product" placeholder="Cerca per nome o codice" value={q} onChange={e => setQ(e.target.value)} autoComplete="off" />
      {q.trim().length >= 2 && (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card" aria-label="Prodotti trovati">
          {matches.length === 0 && <li className="p-2 text-sm text-muted-foreground">Nessun prodotto trovato: aggiungi una riga scritta a mano.</li>}
          {matches.slice(0, 8).map(m => (
            <li key={m.id}>
              <button
                type="button"
                className="flex w-full justify-between gap-2 p-2 text-left text-sm hover:bg-muted"
                onClick={() => {
                  onPick(m)
                  setQ('')
                  setMatches([])
                }}
              >
                <span className="min-w-0 truncate">
                  {m.code && <span className="text-muted-foreground">{m.code} · </span>}
                  {m.name}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{formatEuro(m.unitPriceCents)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
