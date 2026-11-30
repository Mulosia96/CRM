'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { tidyList } from '@/features/ai/actions'

export function TidyList() {
  const [text, setText] = useState('')
  const [result, setResult] = useState<{ uploadId: string; headers: string[]; rows: string[][] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const lines = text.split('\n').filter(l => l.trim()).length
  const credits = Math.max(1, Math.ceil(lines / 50))
  return (
    <div className="space-y-4">
      <form
        className="space-y-2 rounded-xl border bg-card p-4"
        onSubmit={e => {
          e.preventDefault()
          setError(null)
          start(async () => {
            const r = await tidyList(text)
            if (!r.ok) return setError(r.error)
            setResult(r.data)
          })
        }}
      >
        <Label htmlFor="tidy-text">L’elenco</Label>
        <Textarea
          id="tidy-text"
          rows={10}
          value={text}
          maxLength={60000}
          placeholder={'Per esempio:\nMario Rossi 345 1234567 mario@esempio.it\nGiulia Bianchi, Milano, vuole il catalogo'}
          onChange={e => setText(e.target.value)}
          aria-describedby="tidy-hint"
        />
        <p id="tidy-hint" className="text-xs text-muted-foreground">
          Al massimo 500 righe alla volta. {lines > 0 && `Usa ${credits} ${credits === 1 ? 'credito' : 'crediti'} IA.`} L’assistente non inventa dati: quello che non è scritto resta vuoto.
        </p>
        <Button type="submit" disabled={pending || !text.trim()}>
          <Sparkles aria-hidden />
          {pending ? 'Sto sistemando…' : 'Sistema l’elenco'}
        </Button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
      {result && (
        <section aria-labelledby="tidy-result" className="space-y-3">
          <h2 id="tidy-result" className="text-lg font-semibold">
            {result.rows.length === 1 ? 'Ho trovato 1 persona' : `Ho trovato ${result.rows.length} persone`}
          </h2>
          {/* A wide table scrolls sideways: the region takes the focus, so it scrolls with the keyboard too. */}
          <div className="overflow-x-auto rounded-xl border bg-card" role="region" aria-labelledby="tidy-result" tabIndex={0}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left">
                  {result.headers.map(h => (
                    <th key={h} className="p-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r, i) => (
                  <tr key={i} className="border-b last:border-0">
                    {r.map((c, j) => (
                      <td key={j} className="p-2">
                        {c || <span className="text-muted-foreground">—</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-muted-foreground">
            Nel prossimo passo il CRM controlla doppioni ed errori prima di importare. Potrai annullare l’import per 30 giorni.
          </p>
          <Button nativeButton={false} render={<Link href={`/importa?caricamento=${result.uploadId}`} />}>Continua con l’import</Button>
        </section>
      )}
    </div>
  )
}
