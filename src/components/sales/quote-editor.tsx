'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react'
import { ArrowDown, ArrowUp, FileText, Plus, Send, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { findProducts } from '@/features/products/actions'
import type { ProductChoice } from '@/features/products/service'
import { markQuoteGiven, saveQuote } from '@/features/sales/quote-actions'
import { quoteTotals, VAT_RATES, vatLabel, type VatRate } from '@/features/sales/totals'
import { formatEuro, parseEuroToCents } from '@/lib/money'
import { SendQuoteDialog } from './send-quote-dialog'

// The editor of a draft quote (plan tappa 7, Task 5): lines typed or taken from the catalogue, totals as you type.

export type EditorLine = {
  catalogItemId: string | null
  name: string
  description: string | null
  quantity: string
  unit: string | null
  unitPriceCents: number
  discountPercent: string
  vatRate: VatRate
  vatNote: string | null
}

type Row = Omit<EditorLine, 'unitPriceCents'> & { key: number; price: string }

const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'
const centsText = (c: number) => (c / 100).toLocaleString('it-IT', { minimumFractionDigits: 2, useGrouping: false })
let nextKey = 1
const toRow = (l: EditorLine): Row => ({ ...l, key: nextKey++, price: centsText(l.unitPriceCents) })
const blank = (): Row =>
  toRow({ catalogItemId: null, name: '', description: null, quantity: '1', unit: null, unitPriceCents: 0, discountPercent: '0', vatRate: 22, vatNote: null })

/** Totals while typing: a line with a quantity or price not yet valid counts as zero. */
function safeTotals(rows: Row[], discount: string) {
  const lines = rows.map(r => ({
    quantity: /^\d+([.,]\d{1,3})?$/.test(r.quantity.trim()) ? r.quantity.trim() : '0',
    unitPriceCents: parseEuroToCents(r.price) ?? 0,
    discountPercent:
      /^\d{1,3}([.,]\d{1,2})?$/.test(r.discountPercent.trim()) && Number(r.discountPercent.replace(',', '.')) <= 100 ? r.discountPercent.trim() : '0',
    vatRate: r.vatRate,
    vatNote: r.vatNote,
  }))
  const d = /^\d{1,3}([.,]\d{1,2})?$/.test(discount.trim()) && Number(discount.replace(',', '.')) <= 100 ? discount.trim() : '0'
  try {
    return quoteTotals(lines, d)
  } catch {
    return null
  }
}

function CatalogSearch({ quoteId, onPick }: { quoteId: string; onPick: (i: ProductChoice) => void }) {
  const id = useId()
  const [q, setQ] = useState('')
  const [matches, setMatches] = useState<ProductChoice[]>([])
  useEffect(() => {
    const t = setTimeout(async () => setMatches(q.trim().length >= 2 ? await findProducts(q, quoteId) : []), 200)
    return () => clearTimeout(t)
  }, [q, quoteId])
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Aggiungi un prodotto</Label>
      <Input id={id} value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca per nome o codice, almeno 2 lettere" autoComplete="off" />
      {matches.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-lg border bg-card text-sm" aria-label="Prodotti trovati">
          {matches.slice(0, 8).map(m => (
            <li key={m.id}>
              <button
                type="button"
                className="flex w-full justify-between gap-2 p-2 text-left hover:bg-muted/50"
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
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {formatEuro(m.unitPriceCents)}
                  {m.unit && ` / ${m.unit}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && matches.length === 0 && <p className="text-xs text-muted-foreground">Nessun prodotto trovato: scrivi la riga a mano qui sotto.</p>}
    </div>
  )
}

/** A row counts once it has a description or a price other than zero: the empty first row shows "0,00". */
const isFilled = (r: { name: string; price: string }) => r.name.trim() !== '' || (parseEuroToCents(r.price.trim() || '0') ?? 1) !== 0

export function QuoteEditor({
  quoteId,
  initial,
  canSend,
}: {
  quoteId: string
  initial: { title: string | null; validUntil: string | null; notes: string | null; terms: string | null; discountPercent: string; lines: EditorLine[] }
  canSend: boolean
}) {
  const router = useRouter()
  const id = useId()
  const [title, setTitle] = useState(initial.title ?? '')
  const [validUntil, setValidUntil] = useState(initial.validUntil ?? '')
  const [notes, setNotes] = useState(initial.notes ?? '')
  const [terms, setTerms] = useState(initial.terms ?? '')
  const [discount, setDiscount] = useState(initial.discountPercent === '0' ? '' : initial.discountPercent)
  const [rows, setRows] = useState<Row[]>(() => (initial.lines.length ? initial.lines.map(toRow) : [blank()]))
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [dirty, setDirty] = useState(false)
  const [sending, setSending] = useState(false)
  const [pending, startTransition] = useTransition()
  const lastName = useRef<HTMLInputElement>(null)

  const totals = useMemo(() => safeTotals(rows, discount), [rows, discount])
  const change = (key: number, patch: Partial<Row>) => {
    setDirty(true)
    setRows(rs => rs.map(r => (r.key === key ? { ...r, ...patch } : r)))
  }
  const move = (i: number, by: number) => {
    setDirty(true)
    setRows(rs => {
      const next = [...rs]
      ;[next[i], next[i + by]] = [next[i + by], next[i]]
      return next
    })
  }

  /** Validates the form and saves it; returns false and shows why when it cannot. */
  async function save(): Promise<boolean> {
    setMsg(null)
    const filled = rows.filter(isFilled)
    const lines: EditorLine[] = []
    for (const [i, r] of filled.entries()) {
      const cents = parseEuroToCents(r.price || '0')
      if (cents === null) {
        setMsg({ ok: false, text: `Riga ${i + 1}: scrivi il prezzo, per esempio 40 o 12,50` })
        return false
      }
      lines.push({
        catalogItemId: r.catalogItemId,
        name: r.name,
        description: r.description,
        quantity: r.quantity,
        unit: r.unit,
        unitPriceCents: cents,
        discountPercent: r.discountPercent,
        vatRate: r.vatRate,
        vatNote: r.vatNote,
      })
    }
    const res = await saveQuote(quoteId, { title, validUntil: validUntil || null, notes, terms, discountPercent: discount || '0', lines })
    if (!res.ok) {
      setMsg({ ok: false, text: res.error })
      return false
    }
    setDirty(false)
    return true
  }

  return (
    <form
      className="space-y-6"
      onSubmit={e => {
        e.preventDefault()
        startTransition(async () => {
          if (await save()) {
            setMsg({ ok: true, text: 'Bozza salvata.' })
            router.refresh()
          }
        })
      }}
    >
      <div className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-[1fr_12rem]">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-title`}>Oggetto</Label>
          <Input
            id={`${id}-title`}
            value={title}
            onChange={e => {
              setTitle(e.target.value)
              setDirty(true)
            }}
            placeholder="Per esempio “Rifacimento bagno”"
            maxLength={160}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-valid`}>Valido fino al</Label>
          <Input
            id={`${id}-valid`}
            type="date"
            value={validUntil}
            onChange={e => {
              setValidUntil(e.target.value)
              setDirty(true)
            }}
          />
        </div>
      </div>

      <section className="space-y-3" aria-labelledby={`${id}-lines`}>
        <h2 id={`${id}-lines`} className="font-medium">
          Righe
        </h2>
        <ol className="space-y-3">
          {rows.map((r, i) => (
            <li key={r.key} className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-6" aria-label={`Riga ${i + 1}`}>
              <div className="space-y-1 sm:col-span-4">
                <Label htmlFor={`${id}-${r.key}-name`}>Descrizione</Label>
                <Input
                  id={`${id}-${r.key}-name`}
                  ref={i === rows.length - 1 ? lastName : undefined}
                  value={r.name}
                  maxLength={200}
                  onChange={e => change(r.key, { name: e.target.value })}
                />
              </div>
              <div className="flex items-end justify-end gap-1 sm:col-span-2">
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Sposta su la riga ${i + 1}`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Sposta giù la riga ${i + 1}`}
                  disabled={i === rows.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown aria-hidden />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Togli la riga ${i + 1}`}
                  onClick={() => {
                    setDirty(true)
                    setRows(rs => rs.filter(x => x.key !== r.key))
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
              <div className="space-y-1 sm:col-span-6">
                <Label htmlFor={`${id}-${r.key}-desc`}>Dettagli (facoltativi)</Label>
                <Input
                  id={`${id}-${r.key}-desc`}
                  value={r.description ?? ''}
                  maxLength={1000}
                  onChange={e => change(r.key, { description: e.target.value || null })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${id}-${r.key}-qty`}>Quantità</Label>
                <Input id={`${id}-${r.key}-qty`} inputMode="decimal" value={r.quantity} onChange={e => change(r.key, { quantity: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${id}-${r.key}-unit`}>Unità</Label>
                <Input id={`${id}-${r.key}-unit`} value={r.unit ?? ''} maxLength={30} onChange={e => change(r.key, { unit: e.target.value || null })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${id}-${r.key}-price`}>Prezzo (€)</Label>
                <Input id={`${id}-${r.key}-price`} inputMode="decimal" value={r.price} onChange={e => change(r.key, { price: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${id}-${r.key}-disc`}>Sconto %</Label>
                <Input
                  id={`${id}-${r.key}-disc`}
                  inputMode="decimal"
                  value={r.discountPercent === '0' ? '' : r.discountPercent}
                  placeholder="0"
                  onChange={e => change(r.key, { discountPercent: e.target.value || '0' })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${id}-${r.key}-vat`}>IVA</Label>
                <select
                  id={`${id}-${r.key}-vat`}
                  className={selectClass}
                  value={r.vatRate}
                  onChange={e => change(r.key, { vatRate: Number(e.target.value) as VatRate })}
                >
                  {VAT_RATES.map(v => (
                    <option key={v} value={v}>
                      {vatLabel(v)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col justify-end text-right">
                <span className="text-xs text-muted-foreground">Importo</span>
                <span className="font-medium tabular-nums">{formatEuro(totals?.lines[i]?.netCents ?? 0)}</span>
              </div>
              {r.vatRate === 0 && (
                <div className="space-y-1 sm:col-span-6">
                  <Label htmlFor={`${id}-${r.key}-note`}>Dicitura dell’esenzione</Label>
                  <Input
                    id={`${id}-${r.key}-note`}
                    value={r.vatNote ?? ''}
                    maxLength={200}
                    placeholder="Per esempio “Operazione esente art. 10 DPR 633/72”"
                    onChange={e => change(r.key, { vatNote: e.target.value || null })}
                  />
                </div>
              )}
            </li>
          ))}
        </ol>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <CatalogSearch
            quoteId={quoteId}
            onPick={item => {
              setDirty(true)
              setRows(rs => [
                ...rs.filter(isFilled),
                toRow({
                  catalogItemId: item.id,
                  name: item.name,
                  description: item.description,
                  quantity: '1',
                  unit: item.unit,
                  unitPriceCents: item.unitPriceCents,
                  discountPercent: '0',
                  vatRate: item.vatRate,
                  vatNote: item.vatNote,
                }),
              ])
            }}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setRows(rs => [...rs, blank()])
              setTimeout(() => lastName.current?.focus(), 0)
            }}
          >
            <Plus aria-hidden />
            Riga scritta a mano
          </Button>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4 rounded-xl border bg-card p-4">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-notes`}>Note per il cliente (facoltative)</Label>
            <Textarea
              id={`${id}-notes`}
              rows={3}
              value={notes}
              maxLength={4000}
              onChange={e => {
                setNotes(e.target.value)
                setDirty(true)
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-terms`}>Condizioni</Label>
            <Textarea
              id={`${id}-terms`}
              rows={4}
              value={terms}
              maxLength={4000}
              onChange={e => {
                setTerms(e.target.value)
                setDirty(true)
              }}
            />
          </div>
        </div>
        <div className="space-y-2 rounded-xl border bg-card p-4 text-sm" aria-live="polite">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-discount`}>Sconto su tutto il preventivo %</Label>
            <Input
              id={`${id}-discount`}
              inputMode="decimal"
              value={discount}
              placeholder="0"
              onChange={e => {
                setDiscount(e.target.value)
                setDirty(true)
              }}
            />
          </div>
          {totals && (
            <dl className="space-y-1 pt-2">
              {totals.discountCents > 0 && (
                <>
                  <div className="flex justify-between">
                    <dt>Totale righe</dt>
                    <dd className="tabular-nums">{formatEuro(totals.subtotalCents)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Sconto</dt>
                    <dd className="tabular-nums">−{formatEuro(totals.discountCents)}</dd>
                  </div>
                </>
              )}
              <div className="flex justify-between">
                <dt>Imponibile</dt>
                <dd className="tabular-nums">{formatEuro(totals.taxableCents)}</dd>
              </div>
              {totals.byRate
                .filter(r => r.rate > 0)
                .map(r => (
                  <div key={r.rate} className="flex justify-between text-muted-foreground">
                    <dt>IVA {r.rate}%</dt>
                    <dd className="tabular-nums">{formatEuro(r.vatCents)}</dd>
                  </div>
                ))}
              <div className="flex justify-between border-t pt-1 text-base font-semibold">
                <dt>Totale</dt>
                <dd className="tabular-nums">{formatEuro(totals.totalCents)}</dd>
              </div>
            </dl>
          )}
        </div>
      </div>

      {msg && (
        <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-muted-foreground' : 'text-destructive'}`}>
          {msg.text}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" disabled={pending}>
          Salva la bozza
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              if (dirty && !(await save())) return
              window.open(`/trattative/preventivi/${quoteId}/pdf`, '_blank', 'noopener')
            })
          }
        >
          <FileText aria-hidden />
          Anteprima PDF
        </Button>
        {canSend && (
          <Button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                if (await save()) setSending(true)
              })
            }
          >
            <Send aria-hidden />
            Invia al cliente
          </Button>
        )}
        {canSend && (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                if (!(await save())) return
                if (!confirm('Il preventivo riceve il numero e non si potrà più cambiare (potrai farne una nuova versione). Continuare?')) return
                const r = await markQuoteGiven(quoteId)
                if (!r.ok) return setMsg({ ok: false, text: r.error })
                router.refresh()
              })
            }
          >
            Consegnato a mano
          </Button>
        )}
      </div>
      {sending && <SendQuoteDialog quoteId={quoteId} isDraft onClose={() => setSending(false)} />}
    </form>
  )
}
