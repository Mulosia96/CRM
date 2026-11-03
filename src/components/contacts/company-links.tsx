'use client'

import Link from 'next/link'
import { useEffect, useState, useTransition } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { findCompanies, linkContactCompany, unlinkContactCompany } from '@/features/companies/actions'
import type { CompanyLink } from '@/features/companies/service'

export function CompanyLinks({ contactId, links, readOnly = false }: { contactId: string; links: CompanyLink[]; readOnly?: boolean }) {
  const [q, setQ] = useState('')
  const [matches, setMatches] = useState<{ id: string; name: string }[]>([])
  const [role, setRole] = useState('')
  const [primary, setPrimary] = useState(links.length === 0)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (q.trim().length < 2) return
    const id = setTimeout(async () => {
      const r = await findCompanies(q)
      if (r.ok) setMatches(r.data.filter(m => !links.some(l => l.companyId === m.id)))
    }, 250)
    return () => clearTimeout(id)
  }, [q, links])

  function run(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) setError(r.error ?? 'Errore')
    })
  }

  return (
    <section className="space-y-3">
      <h2 className="font-medium">Aziende</h2>
      {links.length === 0 && <p className="text-sm text-muted-foreground">Non è collegato a nessuna azienda.</p>}
      <ul className="space-y-2">
        {links.map(l => (
          <li key={l.companyId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2">
            <span className="min-w-0">
              <Link href={`/aziende/${l.companyId}`} className="font-medium hover:underline">
                {l.name}
              </Link>
              {l.role && <span className="text-sm text-muted-foreground"> · {l.role}</span>} {l.isPrimary && <Badge variant="secondary">Principale</Badge>}
            </span>
            {!readOnly && (
              <span className="flex gap-1">
                {!l.isPrimary && (
                  <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => linkContactCompany(contactId, l.companyId, l.role, true))}>
                    Rendi principale
                  </Button>
                )}
                <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => unlinkContactCompany(contactId, l.companyId))}>
                  Scollega
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <div className="space-y-2 rounded-lg border p-3">
          <Label htmlFor="company-search">Collega a un’azienda</Label>
          <Input id="company-search" placeholder="Cerca per nome o partita IVA" value={q} onChange={e => setQ(e.target.value)} />
          <div className="flex flex-wrap items-center gap-3">
            <Input
              aria-label="Ruolo nell’azienda"
              placeholder="Ruolo (es. titolare)"
              className="max-w-48"
              value={role}
              onChange={e => setRole(e.target.value)}
            />
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={primary} onCheckedChange={v => setPrimary(v)} aria-label="Azienda principale" />
              Azienda principale
            </label>
          </div>
          {q.trim().length >= 2 && (
            <ul className="space-y-1">
              {matches.length === 0 && (
                <li className="text-sm text-muted-foreground">
                  Nessuna azienda trovata.{' '}
                  <Link href="/aziende/nuova" className="underline">
                    Crea una nuova azienda
                  </Link>
                </li>
              )}
              {matches.map(m => (
                <li key={m.id}>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      run(async () => {
                        const r = await linkContactCompany(contactId, m.id, role || null, primary)
                        if (r.ok) {
                          setQ('')
                          setRole('')
                          setMatches([])
                        }
                        return r
                      })
                    }
                  >
                    Collega {m.name}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
