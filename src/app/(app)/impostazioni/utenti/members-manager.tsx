'use client'

import { useState, useTransition } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { changeMemberRole, inviteMember, removeMember } from '@/features/members/actions'
import type { Member } from '@/features/members/service'

type RoleOption = { id: string; name: string }

const selectClass = 'h-9 rounded-lg border border-input bg-card px-2 text-sm disabled:opacity-50'

export function MembersManager({ members, roles, canManage }: { members: Member[]; roles: RoleOption[]; canManage: boolean }) {
  const [email, setEmail] = useState('')
  const defaultRole = roles.find(r => r.name === 'Collaboratore')?.id ?? roles[0]?.id ?? ''
  const [roleId, setRoleId] = useState(defaultRole)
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
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {members.map(m => (
          <li key={m.userId} className="flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{m.email}</p>
              {m.isMe && <p className="text-sm text-muted-foreground">Sei tu</p>}
            </div>
            {canManage ? (
              <div className="flex items-center gap-2">
                <select
                  aria-label={`Ruolo di ${m.email}`}
                  className={selectClass}
                  value={m.roleId}
                  disabled={pending}
                  onChange={e => {
                    const next = e.target.value
                    run(() => changeMemberRole(m.userId, next), 'Ruolo aggiornato')
                  }}
                >
                  {roles.map(r => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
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
              <Badge variant="secondary">{m.roleName}</Badge>
            )}
          </li>
        ))}
      </ul>

      {canManage && (
        <form
          className="space-y-3 rounded-xl border bg-card p-4"
          onSubmit={e => {
            e.preventDefault()
            run(async () => {
              const r = await inviteMember(email, roleId)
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
            <div className="space-y-2">
              <Label htmlFor="invite-role">Ruolo</Label>
              <select id="invite-role" className={`${selectClass} w-full sm:w-48`} value={roleId} onChange={e => setRoleId(e.target.value)}>
                {roles.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" disabled={pending}>
              Invita
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">Cosa può fare ogni ruolo lo vedi e lo cambi in Impostazioni › Ruoli e permessi.</p>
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
