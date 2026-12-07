'use client'

import { useState, useTransition } from 'react'
import { Panel } from '@/components/layout/panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { PlanLimits } from '@/db/schema'
import { adminChangePlan, adminEnterAccount, adminGiftMonth, adminSetFreeMonths, adminSetGrowth, adminSetLimits, adminSuspend, adminUnsuspend } from '@/features/admin/actions'

const selectClass = 'h-9 rounded-lg border border-input bg-card px-2 text-sm'
const numOrNull = (v: string) => (v.trim() === '' ? undefined : Number(v))

/** What Simone can change on one account; every change goes in the account's register. */
export function AccountActions(props: {
  accountId: string
  plan: 'base' | 'pro'
  period: 'month' | 'year'
  suspended: boolean
  canEnter: boolean
  custom: Partial<PlanLimits>
  growth: boolean
}) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  const [months, setMonths] = useState('1')
  const [plan, setPlan] = useState<string>(props.plan)
  const [period, setPeriod] = useState<string>(props.period)
  const [reason, setReason] = useState('')
  const [users, setUsers] = useState(props.custom.users?.toString() ?? '')
  const [contacts, setContacts] = useState(props.custom.contacts?.toString() ?? '')
  const [emails, setEmails] = useState(props.custom.emailsMonth?.toString() ?? '')
  const [aiCredits, setAiCredits] = useState(props.custom.aiCredits?.toString() ?? '')
  const run = (fn: () => Promise<{ ok: boolean; error?: string } | undefined | void>, done: string) =>
    start(async () => {
      setMsg(null)
      const r = await fn()
      if (r && !r.ok) setMsg({ ok: false, text: r.error ?? 'Errore' })
      else setMsg({ ok: true, text: done })
    })
  const id = props.accountId
  return (
    <Panel title="Azioni">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="months">Mesi gratis da oggi (0 li toglie)</Label>
          <div className="flex gap-2">
            <Input id="months" type="number" min={0} max={120} value={months} onChange={e => setMonths(e.target.value)} className="w-24" />
            <Button variant="outline" disabled={pending} onClick={() => run(() => adminSetFreeMonths(id, Number(months)), 'Mesi gratis salvati')}>
              Salva
            </Button>
            <Button variant="outline" disabled={pending} onClick={() => run(() => adminGiftMonth(id), 'Un mese in regalo aggiunto')}>
              Regala un mese
            </Button>
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Farsi trovare</p>
          <p className="text-xs text-muted-foreground">
            {props.growth ? 'Attivo: studio di mercato, post settimanali e passaparola.' : 'Spento per questo account.'}
          </p>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => run(() => adminSetGrowth(id, !props.growth), props.growth ? 'Farsi trovare spento' : 'Farsi trovare acceso')}
          >
            {props.growth ? 'Spegni' : 'Accendi'}
          </Button>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Piano senza pagamento</p>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Piano" className={selectClass} value={plan} onChange={e => setPlan(e.target.value)}>
              <option value="base">Base</option>
              <option value="pro">Pro</option>
            </select>
            <select aria-label="Periodo" className={selectClass} value={period} onChange={e => setPeriod(e.target.value)}>
              <option value="month">Mensile</option>
              <option value="year">Annuale</option>
            </select>
            <Button variant="outline" disabled={pending} onClick={() => run(() => adminChangePlan(id, plan, period), 'Piano cambiato')}>
              Cambia piano
            </Button>
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Limiti personalizzati (vuoto = quelli del piano)</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Label className="flex flex-col items-start gap-1 text-xs">
              Utenti
              <Input type="number" min={0} value={users} onChange={e => setUsers(e.target.value)} />
            </Label>
            <Label className="flex flex-col items-start gap-1 text-xs">
              Contatti
              <Input type="number" min={0} value={contacts} onChange={e => setContacts(e.target.value)} />
            </Label>
            <Label className="flex flex-col items-start gap-1 text-xs">
              Email al mese
              <Input type="number" min={0} value={emails} onChange={e => setEmails(e.target.value)} />
            </Label>
            <Label className="flex flex-col items-start gap-1 text-xs">
              Crediti IA al mese
              <Input type="number" min={0} value={aiCredits} onChange={e => setAiCredits(e.target.value)} />
            </Label>
          </div>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() =>
              run(() => adminSetLimits(id, { users: numOrNull(users), contacts: numOrNull(contacts), emailsMonth: numOrNull(emails), aiCredits: numOrNull(aiCredits) }), 'Limiti salvati')
            }
          >
            Salva i limiti
          </Button>
        </fieldset>
        <div className="space-y-2">
          {props.suspended ? (
            <Button variant="outline" disabled={pending} onClick={() => run(() => adminUnsuspend(id), 'Sospensione tolta')}>
              Togli la sospensione
            </Button>
          ) : (
            <>
              <Label htmlFor="reason">Motivo della sospensione</Label>
              <div className="flex gap-2">
                <Input id="reason" value={reason} onChange={e => setReason(e.target.value)} />
                <Button variant="destructive" disabled={pending} onClick={() => run(() => adminSuspend(id, reason), 'Account sospeso')}>
                  Sospendi
                </Button>
              </div>
            </>
          )}
          {props.canEnter && (
            <Button className="mt-2" disabled={pending} onClick={() => run(() => adminEnterAccount(id), 'Apro il CRM…')}>
              Entra come assistenza
            </Button>
          )}
        </div>
      </div>
      {msg && (
        <p role={msg.ok ? 'status' : 'alert'} className={`mt-3 text-sm ${msg.ok ? '' : 'text-destructive'}`}>
          {msg.text}
        </p>
      )}
    </Panel>
  )
}
