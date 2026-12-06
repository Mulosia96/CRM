'use client'

import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import { setCompanyPriceList } from '@/features/products/actions'

/** The price list of a company (Pro): its quotes take the prices of the list. */
export function CompanyPriceList({ companyId, current, lists, readOnly }: { companyId: string; current: string | null; lists: { id: string; name: string }[]; readOnly: boolean }) {
  const id = useId()
  const router = useRouter()
  const [value, setValue] = useState(current ?? '')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <section className="space-y-2">
      <h2 className="font-medium">
        <label htmlFor={id}>Listino</label>
      </h2>
      <select
        id={id}
        className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm"
        value={value}
        disabled={readOnly || pending}
        aria-describedby={`${id}-help`}
        onChange={e => {
          const next = e.target.value
          setValue(next)
          setError(null)
          startTransition(async () => {
            const r = await setCompanyPriceList(companyId, next || null)
            if (!r.ok) {
              setError(r.error)
              setValue(current ?? '')
            } else router.refresh()
          })
        }}
      >
        <option value="">Prezzi normali</option>
        {lists.map(l => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        I nuovi preventivi di questa azienda prendono i prezzi del listino.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
