'use client'

import Link from 'next/link'
import { useId, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { importProducts } from '@/features/products/actions'
import type { ProductImportResult } from '@/features/products/transfer'

/** Upload of an Excel or CSV of products; the result says what was created, updated and skipped. */
export function ProductImportForm() {
  const id = useId()
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<ProductImportResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <form
      className="space-y-3"
      onSubmit={e => {
        e.preventDefault()
        if (!file) return setError('Scegli un file Excel o CSV')
        setError(null)
        setResult(null)
        const form = new FormData()
        form.set('file', file)
        startTransition(async () => {
          const r = await importProducts(form)
          if (!r.ok) setError(r.error)
          else setResult(r.data)
        })
      }}
    >
      <div className="space-y-1.5">
        <label htmlFor={id} className="text-sm font-medium">
          File Excel (.xlsx) o CSV
        </label>
        <input
          id={id}
          type="file"
          accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="block text-sm file:mr-2 file:rounded-md file:border file:bg-card file:px-2 file:py-1"
          onChange={e => setFile(e.target.files?.[0] ?? null)}
        />
      </div>
      <Button type="submit" disabled={pending || !file}>
        {pending ? 'Importazione in corso…' : 'Importa'}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {result && (
        <div role="status" className="space-y-2 rounded-lg border p-3 text-sm">
          <p>
            Fatto: {result.created.toLocaleString('it-IT')} prodotti nuovi, {result.updated.toLocaleString('it-IT')} aggiornati.{' '}
            <Link href="/prodotti" className="text-primary underline-offset-4 hover:underline">
              Vai ai prodotti
            </Link>
          </p>
          {result.errors.length > 0 && (
            <>
              <p>{result.errors.length.toLocaleString('it-IT')} righe non importate:</p>
              <ul className="max-h-60 list-disc space-y-0.5 overflow-auto pl-5">
                {result.errors.slice(0, 200).map(e => (
                  <li key={e.row}>
                    Riga {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </form>
  )
}
