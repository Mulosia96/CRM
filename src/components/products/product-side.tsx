'use client'

import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { deleteProduct, setProductActive, uploadProductImage } from '@/features/products/actions'

/** The photo of a product: one per product, PNG, JPG or WEBP up to 2 MB. */
export function ProductImage({ id, url, name, canEdit }: { id: string; url: string | null; name: string; canEdit: boolean }) {
  const inputId = useId()
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  function send(file: File | null) {
    setError(null)
    const form = new FormData()
    if (file) form.set('file', file)
    startTransition(async () => {
      const r = await uploadProductImage(id, form)
      if (!r.ok) setError(r.error)
      else router.refresh()
    })
  }
  return (
    <div className="space-y-2">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- photo stored in Supabase Storage
        <img src={url} alt={`Foto di ${name}`} className="aspect-square w-full max-w-60 rounded-lg border object-cover" />
      ) : (
        <div className="flex aspect-square w-full max-w-60 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">Nessuna foto</div>
      )}
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <label htmlFor={inputId} className="inline-flex">
            <span className="sr-only">Scegli la foto di {name}</span>
            <input
              id={inputId}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={pending}
              className="max-w-60 text-sm file:mr-2 file:rounded-md file:border file:bg-card file:px-2 file:py-1"
              onChange={e => send(e.target.files?.[0] ?? null)}
            />
          </label>
          {url && (
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => send(null)}>
              Togli la foto
            </Button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/** Active / not active, and delete for good when nothing uses it. */
export function ProductStatus({ id, active, canEdit, canDelete }: { id: string; active: boolean; canEdit: boolean; canDelete: boolean }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <div className="space-y-2">
      <p className="text-sm">
        {active ? 'Attivo: si può scegliere nei preventivi e negli ordini.' : 'Non attivo: resta nei preventivi e negli ordini già fatti, ma non viene più proposto.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setError(null)
                const r = await setProductActive(id, !active)
                if (!r.ok) setError(r.error)
                else router.refresh()
              })
            }
          >
            {active ? 'Togli dai prodotti attivi' : 'Rendi di nuovo attivo'}
          </Button>
        )}
        {canDelete && (
          <Button
            size="sm"
            variant="destructive"
            disabled={pending}
            onClick={() => {
              if (!confirm('Eliminare il prodotto per sempre?')) return
              startTransition(async () => {
                setError(null)
                const r = await deleteProduct(id)
                if (!r.ok) setError(r.error)
                else router.push('/prodotti')
              })
            }}
          >
            Elimina
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
