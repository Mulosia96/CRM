'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { saveProgram } from '@/features/loyalty/actions'
import { LEVEL_LABEL, LEVEL_ORDER, pointsForOrder, WEEKDAY_LABEL, type LoyaltyProgram, type Weekday } from '@/features/loyalty/rules'
import { formatEuro, parseEuroToCents } from '@/lib/money'

type LevelKey = Exclude<(typeof LEVEL_ORDER)[number], 'nuovo'>
const LEVELS = LEVEL_ORDER.slice(1) as LevelKey[]

type Draft = {
  pointsPerEuro: string
  rounding: LoyaltyProgram['rounding']
  welcomeBonus: string
  multipliers: { weekday: Weekday; factor: string }[]
  birthdayRewardId: string
  minDaysSinceSet: string
  levels: Record<LevelKey, { minOrders: string; spent: string }>
}

const num = (v: string) => Number(v.trim().replace(',', '.'))
const plain = (n: number) => String(n).replace('.', ',')
const euros = (cents: number) => formatEuro(cents).replace(/\s?€/, '')

function toDraft(p: LoyaltyProgram): Draft {
  return {
    pointsPerEuro: plain(p.pointsPerEuro),
    rounding: p.rounding,
    welcomeBonus: String(p.welcomeBonus),
    multipliers: p.multipliers.map(m => ({ weekday: m.weekday, factor: plain(m.factor) })),
    birthdayRewardId: p.birthday.rewardId ?? '',
    minDaysSinceSet: String(p.birthday.minDaysSinceSet),
    levels: Object.fromEntries(LEVELS.map(k => [k, { minOrders: String(p.levels[k].minOrders), spent: euros(p.levels[k].minSpentCents) }])) as Draft['levels'],
  }
}

function toProgram(d: Draft): LoyaltyProgram | string {
  const levels = {} as LoyaltyProgram['levels']
  for (const k of LEVELS) {
    const spent = parseEuroToCents(d.levels[k].spent)
    if (spent === null) return `Controlla la spesa del livello ${LEVEL_LABEL[k]}`
    levels[k] = { minOrders: num(d.levels[k].minOrders), minSpentCents: spent }
  }
  return {
    pointsPerEuro: num(d.pointsPerEuro),
    rounding: d.rounding,
    welcomeBonus: num(d.welcomeBonus),
    multipliers: d.multipliers.map(m => ({ weekday: m.weekday, factor: num(m.factor) })),
    birthday: { rewardId: d.birthdayRewardId || null, minDaysSinceSet: num(d.minDaysSinceSet) },
    levels,
  }
}

const selectClass = 'h-9 rounded-lg border border-input bg-card px-2 text-sm disabled:opacity-50'

/** Loyalty rules: points per euro, welcome bonus, multiplied days, birthday gift, level thresholds. */
export function ProgramForm({ program, rewards, canManage }: { program: LoyaltyProgram; rewards: { id: string; name: string }[]; canManage: boolean }) {
  const router = useRouter()
  const [d, setD] = useState<Draft>(() => toDraft(program))
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()

  const rate = num(d.pointsPerEuro)
  const example =
    Number.isFinite(rate) && rate > 0
      ? pointsForOrder({ ...program, pointsPerEuro: rate, rounding: d.rounding, multipliers: [], welcomeBonus: 0 }, 1250, new Date(), false)
      : null
  const freeDays = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).filter(w => !d.multipliers.some(m => m.weekday === w))

  function save(e: React.FormEvent) {
    e.preventDefault()
    setMessage(null)
    const p = toProgram(d)
    if (typeof p === 'string') return setMessage({ ok: false, text: p })
    startTransition(async () => {
      const r = await saveProgram(p)
      if (!r.ok) return setMessage({ ok: false, text: r.error })
      setMessage({ ok: true, text: 'Regole salvate' })
      router.refresh()
    })
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <fieldset disabled={!canManage || pending} className="space-y-6">
        <section className="space-y-3">
          <h2 className="font-medium">Punti</h2>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="ppe">Punti per ogni euro</Label>
              <Input id="ppe" inputMode="decimal" className="w-28" value={d.pointsPerEuro} onChange={e => setD({ ...d, pointsPerEuro: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rounding">Arrotondamento</Label>
              <select id="rounding" className={selectClass} value={d.rounding} onChange={e => setD({ ...d, rounding: e.target.value as Draft['rounding'] })}>
                <option value="down">Per difetto</option>
                <option value="nearest">Al punto più vicino</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="welcome">Bonus di benvenuto</Label>
              <Input id="welcome" inputMode="numeric" className="w-28" value={d.welcomeBonus} onChange={e => setD({ ...d, welcomeBonus: e.target.value })} />
            </div>
          </div>
          {example !== null && (
            <p className="text-sm text-muted-foreground">
              Una spesa di 12,50 € dà {example} punti{num(d.welcomeBonus) > 0 && ` (più ${d.welcomeBonus} di benvenuto al primo acquisto)`}
            </p>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="font-medium">Giorni con punti moltiplicati</h2>
          {d.multipliers.length === 0 && <p className="text-sm text-muted-foreground">Nessun giorno speciale.</p>}
          {d.multipliers.map((m, i) => (
            <div key={i} className="flex items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor={`mday-${i}`}>Giorno</Label>
                <select
                  id={`mday-${i}`}
                  className={selectClass}
                  value={m.weekday}
                  onChange={e => setD({ ...d, multipliers: d.multipliers.map((x, j) => (j === i ? { ...x, weekday: Number(e.target.value) as Weekday } : x)) })}
                >
                  {[m.weekday, ...freeDays].map(w => (
                    <option key={w} value={w}>
                      {WEEKDAY_LABEL[w]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor={`mfactor-${i}`}>Punti per</Label>
                <Input
                  id={`mfactor-${i}`}
                  inputMode="decimal"
                  className="w-20"
                  value={m.factor}
                  onChange={e => setD({ ...d, multipliers: d.multipliers.map((x, j) => (j === i ? { ...x, factor: e.target.value } : x)) })}
                />
              </div>
              {canManage && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Togli ${WEEKDAY_LABEL[m.weekday]}`}
                  onClick={() => setD({ ...d, multipliers: d.multipliers.filter((_, j) => j !== i) })}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </div>
          ))}
          {canManage && freeDays.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setD({ ...d, multipliers: [...d.multipliers, { weekday: freeDays[0], factor: '2' }] })}
            >
              <Plus aria-hidden />
              Aggiungi giorno
            </Button>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="font-medium">Regalo di compleanno</h2>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="bday-reward">Premio regalato</Label>
              <select id="bday-reward" className={selectClass} value={d.birthdayRewardId} onChange={e => setD({ ...d, birthdayRewardId: e.target.value })}>
                <option value="">Nessun regalo</option>
                {rewards.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="bday-days">Giorni minimi dall’inserimento della data</Label>
              <Input
                id="bday-days"
                inputMode="numeric"
                className="w-28"
                value={d.minDaysSinceSet}
                onChange={e => setD({ ...d, minDaysSinceSet: e.target.value })}
              />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            I giorni minimi evitano che qualcuno inserisca la data del compleanno solo per avere il regalo subito.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-medium">Livelli</h2>
          <p className="text-sm text-muted-foreground">Un cliente raggiunge un livello con almeno questi ordini oppure questa spesa negli ultimi 12 mesi.</p>
          <div className="grid grid-cols-[auto_6rem_8rem] items-center gap-2 text-sm">
            <span />
            <span className="text-muted-foreground">Ordini</span>
            <span className="text-muted-foreground">Speso (€)</span>
            {LEVELS.map(k => (
              <div key={k} className="contents">
                <span className="font-medium">{LEVEL_LABEL[k]}</span>
                <Input
                  aria-label={`Ordini per il livello ${LEVEL_LABEL[k]}`}
                  inputMode="numeric"
                  value={d.levels[k].minOrders}
                  onChange={e => setD({ ...d, levels: { ...d.levels, [k]: { ...d.levels[k], minOrders: e.target.value } } })}
                />
                <Input
                  aria-label={`Spesa per il livello ${LEVEL_LABEL[k]}`}
                  inputMode="decimal"
                  value={d.levels[k].spent}
                  onChange={e => setD({ ...d, levels: { ...d.levels, [k]: { ...d.levels[k], spent: e.target.value } } })}
                />
              </div>
            ))}
          </div>
        </section>
      </fieldset>

      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-sm font-medium' : 'text-sm text-destructive'}>
          {message.text}
        </p>
      )}
      {canManage && (
        <Button type="submit" disabled={pending}>
          Salva regole
        </Button>
      )}
    </form>
  )
}
