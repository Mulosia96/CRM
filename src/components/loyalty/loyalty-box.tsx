'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { adjustPoints, enroll, setBirthday } from '@/features/loyalty/actions'
import { LEVEL_LABEL } from '@/features/loyalty/rules'
import type { CardStatus } from '@/features/loyalty/service'
import { formatDateTime } from '@/lib/format'

type Movement = { id: string; delta: number; label: string; createdAt: string }
type Props = { contactId: string; status: CardStatus; history: Movement[]; isOwner: boolean; readOnly?: boolean }

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']

/** "Fedeltà" box on the person page: enrolment, points, level, birthday, last movements, owner corrections. */
export function LoyaltyBox({ contactId, status, history, isOwner, readOnly = false }: Props) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [adjusting, setAdjusting] = useState(false)
  const [delta, setDelta] = useState('')
  const [note, setNote] = useState('')
  const [day, setDay] = useState(String(status.birthday?.day ?? ''))
  const [month, setMonth] = useState(String(status.birthday?.month ?? ''))
  const [pending, startTransition] = useTransition()

  function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, after?: () => void) {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) return setError(r.error)
      after?.()
      router.refresh()
    })
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">Fedeltà</h2>
        {status.enrolled && !readOnly && (
          <Link href="/fedelta/cassa" className="text-sm text-muted-foreground hover:underline">
            Apri la cassa
          </Link>
        )}
      </div>

      {!status.enrolled ? (
        readOnly ? (
          <p className="text-sm text-muted-foreground">Non è iscritto alla raccolta punti.</p>
        ) : (
          <Button
            variant="outline"
            className="w-full"
            disabled={pending}
            onClick={() => {
              if (confirm('La persona acconsente alla raccolta punti?')) run(() => enroll(contactId, 'Raccolto di persona'))
            }}
          >
            Iscrivi alla raccolta punti
          </Button>
        )
      ) : (
        <>
          <div className="rounded-lg border bg-card p-3">
            <p data-testid="loyalty-points" className="text-2xl font-semibold">
              {status.points} punti
            </p>
            {status.pendingPoints > 0 && <p className="text-sm text-muted-foreground">+{status.pendingPoints} in arrivo con ordini da ritirare</p>}
            <p className="text-sm text-muted-foreground">Livello {LEVEL_LABEL[status.level]}</p>
          </div>

          {!readOnly && (
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={e => {
                e.preventDefault()
                run(() => setBirthday(contactId, { day: Number(day), month: Number(month) }))
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="bday-day" className="text-xs">
                  Giorno del compleanno
                </Label>
                <Input id="bday-day" inputMode="numeric" className="w-16" value={day} onChange={e => setDay(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bday-month" className="text-xs">
                  Mese
                </Label>
                <select
                  id="bday-month"
                  className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
                  value={month}
                  onChange={e => setMonth(e.target.value)}
                >
                  <option value="">—</option>
                  {MONTHS.map((m, i) => (
                    <option key={m} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" variant="outline" size="sm" disabled={pending || !day || !month}>
                Salva compleanno
              </Button>
            </form>
          )}

          <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
            {history.length === 0 && <li className="p-2 text-muted-foreground">Ancora nessun movimento.</li>}
            {history.map(m => (
              <li key={m.id} className="flex justify-between gap-2 p-2">
                <span className="min-w-0">
                  <span className="block">{m.label}</span>
                  <span className="block text-xs text-muted-foreground">{formatDateTime(m.createdAt)}</span>
                </span>
                <span className={m.delta < 0 ? 'text-destructive' : 'font-medium'}>
                  {m.delta > 0 ? '+' : ''}
                  {m.delta}
                </span>
              </li>
            ))}
          </ul>

          {isOwner &&
            !readOnly &&
            (adjusting ? (
              <form
                className="space-y-2 rounded-lg border bg-card p-3"
                onSubmit={e => {
                  e.preventDefault()
                  run(
                    () => adjustPoints(contactId, Number(delta), note),
                    () => {
                      setAdjusting(false)
                      setDelta('')
                      setNote('')
                    },
                  )
                }}
              >
                <div className="space-y-1">
                  <Label htmlFor="adjust-delta">Punti da aggiungere o togliere</Label>
                  <Input id="adjust-delta" inputMode="numeric" placeholder="10 oppure -10" value={delta} onChange={e => setDelta(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="adjust-note">Motivo</Label>
                  <Input id="adjust-note" value={note} onChange={e => setNote(e.target.value)} required />
                </div>
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={pending}>
                    Salva correzione
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setAdjusting(false)}>
                    Annulla
                  </Button>
                </div>
              </form>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setAdjusting(true)}>
                Correggi punti
              </Button>
            ))}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
