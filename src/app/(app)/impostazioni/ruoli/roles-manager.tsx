'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { roleSummary } from '@/features/members/role-summary'
import { RoleEditor, type EditableRole } from './role-editor'

/** List of the roles with the number of people; one editor open at a time. */
export function RolesManager({ roles }: { roles: EditableRole[] }) {
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [saved, setSaved] = useState(false)
  const done = () => {
    setEditing(null)
    setSaved(true)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {saved ? (
          <p role="status" className="text-sm font-medium">
            Ruolo salvato
          </p>
        ) : (
          <span />
        )}
        <Button
          onClick={() => {
            setSaved(false)
            setEditing('new')
          }}
        >
          <Plus aria-hidden />
          Nuovo ruolo
        </Button>
      </div>
      {editing === 'new' && <RoleEditor role={null} roles={roles} onDone={done} />}

      <div className="overflow-hidden rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="px-4 py-2.5 font-medium">Ruolo</th>
              <th className="px-4 py-2.5 font-medium">Persone</th>
              <th className="px-4 py-2.5 font-medium">
                <span className="sr-only">Azioni</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {roles.map(r => (
              <tr key={r.id} className="border-t align-top first:border-t-0">
                <td className="px-4 py-3">
                  <span className="block font-medium">{r.name}</span>
                  <span className="block text-muted-foreground">
                    {r.preset === 'titolare' ? 'Può fare tutto, compresi abbonamento, utenti, ruoli e cancellazioni definitive.' : roleSummary(r.permissions)}
                  </span>
                  {editing === r.id && (
                    <div className="mt-3">
                      <RoleEditor role={r} roles={roles} onDone={done} />
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">{r.members}</td>
                <td className="px-4 py-3 text-right">
                  {r.preset !== 'titolare' && editing !== r.id && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSaved(false)
                        setEditing(r.id)
                      }}
                    >
                      Modifica
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
