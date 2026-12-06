'use client'

import { useState, useTransition } from 'react'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { PlanLimits } from '@/db/schema'
import { adminUpdatePlan } from '@/features/admin/actions'

type Plan = { key: string; name: string; monthlyCents: number; yearlyCents: number; limits: PlanLimits }

const euros = (c: number) => (c / 100).toFixed(2).replace('.', ',')
const cents = (v: string) => Math.round(Number(v.replace(',', '.')) * 100)
const limit = (v: string) => (v.trim() === '' ? null : Number(v))

export function PlanEditor({ plan }: { plan: Plan }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  const k = plan.key
  return (
    <Panel title={`Piano ${plan.name}`}>
      <form
        className="grid gap-3"
        onSubmit={e => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const get = (n: string) => String(f.get(n) ?? '')
          start(async () => {
            setMsg(null)
            const r = await adminUpdatePlan(k, {
              name: get('name'),
              monthlyCents: cents(get('monthly')),
              yearlyCents: cents(get('yearly')),
              limits: {
                users: limit(get('users')),
                contacts: limit(get('contacts')),
                emailsMonth: limit(get('emails')),
                automations: f.get('automations') === 'on',
                aiCredits: limit(get('aiCredits')),
                productPricing: f.get('productPricing') === 'on',
              },
            })
            setMsg(r.ok ? { ok: true, text: 'Piano salvato' } : { ok: false, text: r.error })
          })
        }}
      >
        <div className="space-y-1">
          <Label htmlFor={`${k}-name`}>Nome</Label>
          <Input id={`${k}-name`} name="name" defaultValue={plan.name} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor={`${k}-monthly`}>Al mese (€)</Label>
            <Input id={`${k}-monthly`} name="monthly" inputMode="decimal" defaultValue={euros(plan.monthlyCents)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${k}-yearly`}>All’anno (€)</Label>
            <Input id={`${k}-yearly`} name="yearly" inputMode="decimal" defaultValue={euros(plan.yearlyCents)} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor={`${k}-users`}>Utenti</Label>
            <Input id={`${k}-users`} name="users" type="number" min={1} defaultValue={plan.limits.users ?? ''} placeholder="senza limite" />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${k}-contacts`}>Contatti</Label>
            <Input id={`${k}-contacts`} name="contacts" type="number" min={1} defaultValue={plan.limits.contacts ?? ''} placeholder="senza limite" />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${k}-emails`}>Email al mese</Label>
            <Input id={`${k}-emails`} name="emails" type="number" min={0} defaultValue={plan.limits.emailsMonth ?? ''} placeholder="senza limite" />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${k}-ai`}>Crediti IA al mese</Label>
            <Input id={`${k}-ai`} name="aiCredits" type="number" min={0} defaultValue={plan.limits.aiCredits ?? ''} placeholder="senza limite" />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="automations" defaultChecked={plan.limits.automations} className="accent-primary" />
          Automazioni comprese
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="productPricing" defaultChecked={plan.limits.productPricing ?? plan.limits.automations} className="accent-primary" />
          Costo d’acquisto e listini dei prodotti
        </label>
        {msg && (
          <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? '' : 'text-destructive'}`}>
            {msg.text}
          </p>
        )}
        <Button type="submit" disabled={pending} className="justify-self-start">
          Salva
        </Button>
      </form>
    </Panel>
  )
}
