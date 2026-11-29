'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { findBusinesses, findPeople } from '@/features/sales/deal-actions'
import { createQuote } from '@/features/sales/quote-actions'
import { RecordPicker, type Picked } from './record-picker'

/** A new quote without a deal: choose the person, the company or both. */
export function NewQuoteForm() {
  const router = useRouter()
  const [contact, setContact] = useState<Picked | null>(null)
  const [company, setCompany] = useState<Picked | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <form
      className="max-w-xl space-y-4"
      onSubmit={e => {
        e.preventDefault()
        if (!contact && !company) return setError('Scegli la persona o l’azienda a cui fai il preventivo')
        startTransition(async () => {
          const r = await createQuote({ contactId: contact?.id ?? null, companyId: company?.id ?? null })
          if (!r.ok) return setError(r.error)
          router.push(`/trattative/preventivi/${r.data.id}`)
        })
      }}
    >
      <RecordPicker label="Persona" placeholder="Cerca per nome, email o telefono" value={contact} onChange={setContact} find={findPeople} />
      <RecordPicker label="Azienda" placeholder="Cerca per nome o partita IVA" value={company} onChange={setCompany} find={findBusinesses} />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        Crea la bozza
      </Button>
    </form>
  )
}
