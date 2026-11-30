'use client'

import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { saveProduct } from '@/features/products/actions'
import { VAT_RATES, vatLabel, type VatRate } from '@/features/sales/totals'
import { formatEuro, parseEuroToCents } from '@/lib/money'

const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'
const centsText = (c: number | null | undefined) => (c === null || c === undefined ? '' : (c / 100).toLocaleString('it-IT', { minimumFractionDigits: 2 }))

export type ProductFormValues = {
  id: string | null
  name: string
  code: string | null
  category: string | null
  description: string | null
  unitPriceCents: number | null
  costCents: number | null
  vatRate: VatRate
  vatNote: string | null
  unit: string | null
  prices: Record<string, number>
}

/** New or changed product. Cost and price lists only with `pricing` (Pro, choice 4B). */
export function ProductForm({
  initial,
  units,
  categories,
  pricing,
  priceLists,
  canEdit,
}: {
  initial: ProductFormValues
  units: string[]
  categories: string[]
  pricing: boolean
  priceLists: { id: string; name: string }[]
  canEdit: boolean
}) {
  const id = useId()
  const router = useRouter()
  const [name, setName] = useState(initial.name)
  const [code, setCode] = useState(initial.code ?? '')
  const [category, setCategory] = useState(initial.category ?? '')
  const [description, setDescription] = useState(initial.description ?? '')
  const [price, setPrice] = useState(centsText(initial.unitPriceCents))
  const [cost, setCost] = useState(centsText(initial.costCents))
  const [vat, setVat] = useState<VatRate>(initial.vatRate)
  const [vatNote, setVatNote] = useState(initial.vatNote ?? '')
  const [unit, setUnit] = useState(initial.unit ?? '')
  const [listPrices, setListPrices] = useState<Record<string, string>>(
    Object.fromEntries(priceLists.map(l => [l.id, centsText(initial.prices[l.id])])),
  )
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, startTransition] = useTransition()

  const priceCents = parseEuroToCents(price)
  const costCents = cost.trim() ? parseEuroToCents(cost) : null
  const margin = priceCents !== null && costCents !== null && priceCents > 0 ? priceCents - costCents : null

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSaved(false)
    if (priceCents === null) return setError('Scrivi il prezzo, per esempio 40 o 12,50')
    if (cost.trim() && costCents === null) return setError('Scrivi il costo come numero, per esempio 8,20')
    const prices: Record<string, number | null> = {}
    for (const l of priceLists) {
      const t = listPrices[l.id]?.trim() ?? ''
      const c = t ? parseEuroToCents(t) : null
      if (t && c === null) return setError(`Controlla il prezzo del listino ${l.name}`)
      prices[l.id] = c
    }
    startTransition(async () => {
      const r = await saveProduct(initial.id, {
        name,
        code,
        category,
        description,
        unitPriceCents: priceCents,
        vatRate: vat,
        vatNote,
        unit,
        ...(pricing ? { costCents, prices } : {}),
      })
      if (!r.ok) return setError(r.error)
      if (!initial.id) router.push(`/prodotti/${r.data.id}`)
      else {
        setSaved(true)
        router.refresh()
      }
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" aria-label={initial.id ? `Modifica ${initial.name}` : 'Nuovo prodotto'}>
      <fieldset disabled={!canEdit || pending} className="contents">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor={`${id}-name`}>Nome</Label>
          <Input id={`${id}-name`} value={name} onChange={e => setName(e.target.value)} placeholder="Per esempio “Ora di lavoro” o “Caffè in grani 1 kg”" maxLength={160} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-code`}>Codice (facoltativo)</Label>
          <Input id={`${id}-code`} value={code} onChange={e => setCode(e.target.value)} maxLength={40} aria-describedby={`${id}-code-help`} />
          <p id={`${id}-code-help`} className="text-xs text-muted-foreground">
            Il tuo codice articolo: non si ripete tra due prodotti.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-cat`}>Categoria (facoltativa)</Label>
          <Input id={`${id}-cat`} value={category} onChange={e => setCategory(e.target.value)} maxLength={60} list={`${id}-cats`} />
          <datalist id={`${id}-cats`}>
            {categories.map(c => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor={`${id}-desc`}>Descrizione (facoltativa)</Label>
          <Textarea id={`${id}-desc`} value={description} onChange={e => setDescription(e.target.value)} maxLength={1000} rows={3} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-price`}>Prezzo di vendita (€, IVA esclusa)</Label>
          <Input id={`${id}-price`} inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="0,00" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-unit`}>Unità</Label>
          <Input id={`${id}-unit`} value={unit} onChange={e => setUnit(e.target.value)} maxLength={30} list={`${id}-units`} placeholder="pezzo, ora, kg…" />
          <datalist id={`${id}-units`}>
            {units.map(u => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-vat`}>IVA</Label>
          <select id={`${id}-vat`} className={selectClass} value={vat} onChange={e => setVat(Number(e.target.value) as VatRate)}>
            {VAT_RATES.map(r => (
              <option key={r} value={r}>
                {vatLabel(r)}
              </option>
            ))}
          </select>
        </div>
        {vat === 0 && (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-note`}>Dicitura dell’esenzione</Label>
            <Input id={`${id}-note`} value={vatNote} onChange={e => setVatNote(e.target.value)} maxLength={200} placeholder="Esente art. 10 DPR 633/72" />
          </div>
        )}
        {pricing ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-cost`}>Costo d’acquisto (€, facoltativo)</Label>
              <Input id={`${id}-cost`} inputMode="decimal" value={cost} onChange={e => setCost(e.target.value)} placeholder="0,00" aria-describedby={`${id}-margin`} />
              <p id={`${id}-margin`} className="text-xs text-muted-foreground" aria-live="polite">
                {margin === null
                  ? 'Serve a calcolare il margine: non compare mai nei preventivi.'
                  : `Margine: ${formatEuro(margin)} (${Math.round((margin / priceCents!) * 100)}%)`}
              </p>
            </div>
            {priceLists.length > 0 && (
              <fieldset className="space-y-2 rounded-lg border p-3 sm:col-span-2">
                <legend className="px-1 text-sm font-medium">Prezzi dei listini</legend>
                <p className="text-xs text-muted-foreground">Vuoto: per quel listino vale il prezzo di vendita.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {priceLists.map(l => (
                    <div key={l.id} className="space-y-1.5">
                      <Label htmlFor={`${id}-list-${l.id}`}>{l.name} (€)</Label>
                      <Input
                        id={`${id}-list-${l.id}`}
                        inputMode="decimal"
                        value={listPrices[l.id] ?? ''}
                        onChange={e => setListPrices({ ...listPrices, [l.id]: e.target.value })}
                        placeholder={price || '0,00'}
                      />
                    </div>
                  ))}
                </div>
              </fieldset>
            )}
          </>
        ) : (
          <p className="text-xs text-muted-foreground sm:col-span-2">Costo d’acquisto, margine e listini per azienda sono compresi nel piano Pro.</p>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm text-muted-foreground sm:col-span-2">
          Salvato.
        </p>
      )}
      {canEdit && (
        <div className="sm:col-span-2">
          <Button type="submit" disabled={pending}>
            {initial.id ? 'Salva le modifiche' : 'Crea il prodotto'}
          </Button>
        </div>
      )}
    </form>
  )
}
