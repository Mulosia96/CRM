'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { adminCreateAccount } from '@/features/admin/actions'

export function NewAccountForm() {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  return (
    <Panel>
      <form
        className="grid max-w-lg gap-3"
        onSubmit={e => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          start(async () => {
            setError(null)
            const r = await adminCreateAccount({
              name: String(f.get('name') ?? ''),
              email: String(f.get('email') ?? ''),
              plan: String(f.get('plan') ?? 'base'),
              freeMonths: Number(f.get('freeMonths') ?? 0),
            })
            if (r.ok) router.push(`/pannello/account/${r.data.accountId}`)
            else setError(r.error)
          })
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="name">Nome dell’attività</Label>
          <Input id="name" name="name" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="email">Email del titolare</Label>
          <Input id="email" name="email" type="email" required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="plan">Piano</Label>
            <select id="plan" name="plan" defaultValue="base" className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm">
              <option value="base">Base</option>
              <option value="pro">Pro</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="freeMonths">Mesi gratis</Label>
            <Input id="freeMonths" name="freeMonths" type="number" min={0} max={120} defaultValue={0} />
          </div>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending} className="justify-self-start">
          Crea e manda l’invito
        </Button>
      </form>
    </Panel>
  )
}
