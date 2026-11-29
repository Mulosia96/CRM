'use client'

import { useId, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { EmptyState } from '@/components/layout/empty-state'
import { archiveCatalogItem, saveCatalogItem } from '@/features/sales/catalog-actions'
import type { CatalogItem } from '@/features/sales/catalog'
import { VAT_RATES, type VatRate } from '@/features/sales/totals'
import { formatEuro, parseEuroToCents } from '@/lib/money'

const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'
export const vatLabel = (r: VatRate) => (r === 0 ? 'Esente (0%)' : `${r}%`)
const centsText = (c: number) => (c / 100).toLocaleString('it-IT', { minimumFractionDigits: 2 })

function ItemForm({ item, units, onDone }: { item: CatalogItem | null; units: string[]; onDone: () => void }) {
  const id = useId()
  const [name, setName] = useState(item?.name ?? '')
  const [description, setDescription] = useState(item?.description ?? '')
  const [price, setPrice] = useState(item ? centsText(item.unitPriceCents) : '')
  const [vat, setVat] = useState<VatRate>(item?.vatRate ?? 22)
  const [vatNote, setVatNote] = useState(item?.vatNote ?? '')
  const [unit, setUnit] = useState(item?.unit ?? '')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <form
      className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2"
      aria-label={item ? `Modifica ${item.name}` : 'Nuova voce del catalogo'}
      onSubmit={e => {
        e.preventDefault()
        setError(null)
        const cents = parseEuroToCents(price)
        if (cents === null) return setError('Scrivi il prezzo, per esempio 40 o 12,50')
        startTransition(async () => {
          const r = await saveCatalogItem(item?.id ?? null, { name, description, unitPriceCents: cents, vatRate: vat, vatNote, unit })
          if (!r.ok) return setError(r.error)
          onDone()
          if (!item) {
            setName('')
            setDescription('')
            setPrice('')
          }
        })
      }}
    >
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${id}-name`}>Nome</Label>
        <Input id={`${id}-name`} value={name} onChange={e => setName(e.target.value)} placeholder="Per esempio “Ora di lavoro”" maxLength={160} />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${id}-desc`}>Descrizione (facoltativa)</Label>
        <Input id={`${id}-desc`} value={description} onChange={e => setDescription(e.target.value)} maxLength={1000} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-price`}>Prezzo (€, IVA esclusa)</Label>
        <Input id={`${id}-price`} inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="0,00" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-unit`}>Unità</Label>
        <Input id={`${id}-unit`} list={`${id}-units`} value={unit} onChange={e => setUnit(e.target.value)} placeholder="pezzo, ora…" maxLength={30} />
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
          <Input id={`${id}-note`} value={vatNote} onChange={e => setVatNote(e.target.value)} placeholder="Esente art. 10 DPR 633/72" maxLength={200} />
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {item ? 'Salva' : 'Aggiungi al catalogo'}
        </Button>
        {item && (
          <Button type="button" variant="ghost" onClick={onDone}>
            Annulla
          </Button>
        )}
      </div>
    </form>
  )
}

export function CatalogManager({ items, units, canEdit }: { items: CatalogItem[]; units: string[]; canEdit: boolean }) {
  const [editing, setEditing] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <div className="space-y-4">
      {items.length === 0 ? (
        <EmptyState title="Il catalogo è vuoto" text={canEdit ? 'Aggiungi i prodotti e i servizi che vendi: li ritrovi pronti nei preventivi.' : undefined} />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {items.map(i =>
            editing === i.id ? (
              <li key={i.id} className="p-2">
                <ItemForm item={i} units={units} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={i.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{i.name}</span>
                  {i.description && <span className="block truncate text-muted-foreground">{i.description}</span>}
                </span>
                <span className="tabular-nums">
                  {formatEuro(i.unitPriceCents)}
                  {i.unit && <span className="text-muted-foreground"> / {i.unit}</span>}
                </span>
                <span className="w-24 text-muted-foreground">IVA {vatLabel(i.vatRate)}</span>
                {canEdit && (
                  <span className="flex gap-1">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(i.id)} aria-label={`Modifica ${i.name}`}>
                      Modifica
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      aria-label={`Togli ${i.name} dal catalogo`}
                      onClick={() => {
                        if (confirm(`Togliere “${i.name}” dal catalogo? I preventivi già fatti non cambiano.`))
                          startTransition(async () => void (await archiveCatalogItem(i.id)))
                      }}
                    >
                      Togli
                    </Button>
                  </span>
                )}
              </li>
            ),
          )}
        </ul>
      )}
      {canEdit && <ItemForm item={null} units={units} onDone={() => {}} />}
    </div>
  )
}
