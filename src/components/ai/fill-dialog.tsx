'use client'

import { useState, useTransition } from 'react'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { applyFill, proposeFill } from '@/features/ai/actions'

type Proposal = { id: string; name: string; reason: string; changes: { field: string; before: string; after: string }[] }

const LABEL: Record<string, string> = { firstName: 'Nome', lastName: 'Cognome', phone: 'Telefono', street: 'Indirizzo', city: 'Città', zip: 'CAP', province: 'Provincia' }

/** "Completa e uniforma" (plan tappa 9, Task 6): before and after, row by row, with a tick for each change. */
export function FillButton({ selected, onDone }: { selected: string[]; onDone: (n: { message: string; operationId?: string }) => void }) {
  const [open, setOpen] = useState(false)
  const [proposals, setProposals] = useState<Proposal[] | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const key = (id: string, field: string) => `${id}|${field}`
  const credits = Math.max(1, Math.ceil(selected.length / 50))

  const ask = () =>
    start(async () => {
      setError(null)
      setProposals(null)
      const r = await proposeFill(selected)
      if (!r.ok) return setError(r.error)
      setProposals(r.data)
      setTicked(new Set(r.data.flatMap(p => p.changes.map(c => key(p.id, c.field)))))
    })

  const save = () =>
    start(async () => {
      const items = (proposals ?? [])
        .map(p => ({ id: p.id, values: Object.fromEntries(p.changes.filter(c => ticked.has(key(p.id, c.field))).map(c => [c.field, c.after])) }))
        .filter(i => Object.keys(i.values).length > 0)
      if (items.length === 0) return setError('Non hai scelto nessuna modifica')
      const r = await applyFill(items)
      if (!r.ok) return setError(r.error)
      setOpen(false)
      onDone({ message: r.data.updated === 1 ? '1 contatto sistemato.' : `${r.data.updated} contatti sistemati.`, operationId: r.data.operationId })
    })

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => (setOpen(true), setProposals(null), setError(null))}>
        <Sparkles aria-hidden />
        Fatti aiutare
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Completa e uniforma {selected.length === 1 ? '1 contatto' : `${selected.length} contatti`}</DialogTitle>
            <DialogDescription>
              L’assistente propone maiuscole, telefoni nel formato giusto, province e CAP che si ricavano dalla città. Vedi prima e dopo e scegli cosa salvare. Usa {credits}{' '}
              {credits === 1 ? 'credito' : 'crediti'} IA.
            </DialogDescription>
          </DialogHeader>
          {!proposals && (
            <Button onClick={ask} disabled={pending} className="justify-self-start">
              {pending ? 'Sto controllando…' : 'Proponi le correzioni'}
            </Button>
          )}
          {proposals && proposals.length === 0 && <p role="status">Questi contatti vanno già bene: nessuna correzione da proporre.</p>}
          {proposals && proposals.length > 0 && (
            <div className="overflow-x-auto rounded-lg border" role="region" aria-label="Correzioni proposte" tabIndex={0}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left">
                    <th className="p-2 font-medium">
                      <span className="sr-only">Salva</span>
                    </th>
                    <th className="p-2 font-medium">Contatto</th>
                    <th className="p-2 font-medium">Campo</th>
                    <th className="p-2 font-medium">Prima</th>
                    <th className="p-2 font-medium">Dopo</th>
                  </tr>
                </thead>
                <tbody>
                  {proposals.flatMap(p =>
                    p.changes.map((c, i) => {
                      const k = key(p.id, c.field)
                      return (
                        <tr key={k} className="border-b last:border-0">
                          <td className="p-2">
                            <input
                              type="checkbox"
                              className="accent-primary"
                              checked={ticked.has(k)}
                              aria-label={`Salva ${LABEL[c.field]} di ${p.name}`}
                              onChange={e => {
                                const next = new Set(ticked)
                                if (e.target.checked) next.add(k)
                                else next.delete(k)
                                setTicked(next)
                              }}
                            />
                          </td>
                          <td className="p-2">{i === 0 ? p.name : ''}</td>
                          <td className="p-2">{LABEL[c.field]}</td>
                          <td className="p-2 text-muted-foreground">{c.before || '—'}</td>
                          <td className="p-2 font-medium">{c.after}</td>
                        </tr>
                      )
                    }),
                  )}
                </tbody>
              </table>
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {proposals && proposals.length > 0 && (
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Lascia stare
              </Button>
              <Button onClick={save} disabled={pending || ticked.size === 0}>
                Salva {ticked.size === 1 ? '1 modifica' : `${ticked.size} modifiche`}
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
