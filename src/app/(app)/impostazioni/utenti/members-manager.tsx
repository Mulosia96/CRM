'use client'

import { useState, useTransition } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { changeMemberRole, inviteMember, removeMember } from '@/features/members/actions'
import type { Role } from '@/features/members/permissions'
import type { Member } from '@/features/members/service'

const ROLE_LABEL: Record<Role, string> = { owner: 'Titolare', collaborator: 'Collaboratore' }

export function MembersManager({ members, canManage }: { members: Member[]; canManage: boolean }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('collaborator')
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null)
  const [pending, startTransition] = useTransition()

  function run(action: () => Promise<{ ok: boolean; error?: string }>, okText: string) {
    setFeedback(null)
    startTransition(async () => {
      const r = await action()
      setFeedback(r.ok ? { kind: 'ok', text: okText } : { kind: 'error', text: r.error ?? 'Errore' })
    })
  }

  return (
    <div className="space-y-6">
      <ul className="divide-y rounded-md border">
        {members.map(m => (
          <li key={m.userId} className="flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{m.email}</p>
              {m.isMe && <p className="text-sm text-muted-foreground">Sei tu</p>}
            </div>
            {canManage ? (
              <div className="flex items-center gap-2">
                <Select
                  value={m.role}
                  onValueChange={v => run(() => changeMemberRole(m.userId, v as Role), 'Ruolo aggiornato')}
                  disabled={pending}
                >
                  <SelectTrigger className="w-40" aria-label={`Ruolo di ${m.email}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="owner">Titolare</SelectItem>
                    <SelectItem value="collaborator">Collaboratore</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() => {
                    if (confirm(`Togliere ${m.email} dall’attività?`)) run(() => removeMember(m.userId), 'Persona rimossa')
                  }}
                >
                  Togli
                </Button>
              </div>
            ) : (
              <Badge variant="secondary">{ROLE_LABEL[m.role]}</Badge>
            )}
          </li>
        ))}
      </ul>

      {canManage && (
        <form
          className="space-y-3 rounded-md border p-4"
          onSubmit={e => {
            e.preventDefault()
            run(async () => {
              const r = await inviteMember(email, role)
              if (r.ok) setEmail('')
              return r
            }, 'Invito mandato')
          }}
        >
          <h2 className="font-medium">Invita una persona</h2>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="invite-email">Email</Label>
              <Input id="invite-email" type="email" value={email} onChange={e => setEmail(e.target.value)} required />
            </div>
            <Select value={role} onValueChange={v => setRole(v as Role)}>
              <SelectTrigger className="w-full sm:w-40" aria-label="Ruolo della persona invitata">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="collaborator">Collaboratore</SelectItem>
                <SelectItem value="owner">Titolare</SelectItem>
              </SelectContent>
            </Select>
            <Button type="submit" disabled={pending}>
              Invita
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Il collaboratore lavora su contatti e aziende, ma non può esportare, eliminare in massa o cambiare le impostazioni.
          </p>
        </form>
      )}

      {feedback && (
        <p role={feedback.kind === 'error' ? 'alert' : 'status'} className={feedback.kind === 'error' ? 'text-sm text-destructive' : 'text-sm'}>
          {feedback.text}
        </p>
      )}
    </div>
  )
}
