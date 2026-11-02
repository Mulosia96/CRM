'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { createReward, reorderRewards, updateReward } from '@/features/loyalty/actions'

type Reward = { id: string; name: string; cost: number; active: boolean }

function RewardRow({
  reward,
  index,
  count,
  canManage,
  onMove,
  onError,
}: {
  reward: Reward
  index: number
  count: number
  canManage: boolean
  onMove: (dir: -1 | 1) => void
  onError: (e: string | null) => void
}) {
  const router = useRouter()
  const [name, setName] = useState(reward.name)
  const [cost, setCost] = useState(String(reward.cost))
  const [active, setActive] = useState(reward.active)
  const [pending, startTransition] = useTransition()
  const dirty = name !== reward.name || cost !== String(reward.cost) || active !== reward.active

  return (
    <li className="flex flex-wrap items-center gap-2 p-3">
      <Input
        aria-label={`Nome del premio ${reward.name}`}
        className="min-w-40 flex-1"
        value={name}
        disabled={!canManage}
        onChange={e => setName(e.target.value)}
      />
      <Input
        aria-label={`Punti del premio ${reward.name}`}
        inputMode="numeric"
        className="w-24"
        value={cost}
        disabled={!canManage}
        onChange={e => setCost(e.target.value)}
      />
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={active} disabled={!canManage} onCheckedChange={v => setActive(v)} aria-label={`Premio ${reward.name} attivo`} />
        Attivo
      </label>
      {canManage && (
        <span className="flex gap-1">
          <Button variant="ghost" size="icon" aria-label={`Sposta su ${reward.name}`} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Sposta giù ${reward.name}`} disabled={index === count - 1} onClick={() => onMove(1)}>
            <ArrowDown aria-hidden />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!dirty || pending}
            onClick={() => {
              onError(null)
              startTransition(async () => {
                const r = await updateReward(reward.id, { name, cost: Number(cost), active })
                if (!r.ok) onError(r.error)
                else router.refresh()
              })
            }}
          >
            Salva
          </Button>
        </span>
      )}
    </li>
  )
}

/** Rewards: name, points, active, order (the cash desk shows them in this order). */
export function RewardsManager({ rewards, canManage }: { rewards: Reward[]; canManage: boolean }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [cost, setCost] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function move(index: number, dir: -1 | 1) {
    const ids = rewards.map(r => r.id)
    ;[ids[index], ids[index + dir]] = [ids[index + dir], ids[index]]
    setError(null)
    startTransition(async () => {
      const r = await reorderRewards(ids)
      if (!r.ok) setError(r.error)
      else router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {rewards.length === 0 && <li className="p-3 text-sm text-muted-foreground">Nessun premio ancora.</li>}
        {rewards.map((r, i) => (
          <RewardRow
            key={`${r.id}-${r.name}-${r.cost}-${r.active}`}
            reward={r}
            index={i}
            count={rewards.length}
            canManage={canManage && !pending}
            onMove={dir => move(i, dir)}
            onError={setError}
          />
        ))}
      </ul>
      {canManage && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={e => {
            e.preventDefault()
            setError(null)
            startTransition(async () => {
              const r = await createReward({ name, cost: Number(cost) })
              if (!r.ok) return setError(r.error)
              setName('')
              setCost('')
              router.refresh()
            })
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="new-reward-name">Nome del nuovo premio</Label>
            <Input id="new-reward-name" placeholder="Bibita" value={name} onChange={e => setName(e.target.value)} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-reward-cost">Punti del nuovo premio</Label>
            <Input id="new-reward-cost" inputMode="numeric" className="w-28" placeholder="15" value={cost} onChange={e => setCost(e.target.value)} required />
          </div>
          <Button type="submit" variant="outline" disabled={pending}>
            Aggiungi premio
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
