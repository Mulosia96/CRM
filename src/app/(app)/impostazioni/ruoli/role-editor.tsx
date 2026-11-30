'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createRole, deleteRole, updateRole } from '@/features/members/actions'
import { ACTION_LABEL, ACTIONS, ALLOWED, AREA_LABEL, AREAS, type Action, type Area, type PermissionSet } from '@/features/members/permissions'
import { roleSummary } from '@/features/members/role-summary'

export type EditableRole = { id: string; name: string; preset: string | null; permissions: PermissionSet; members: number }

function toggle(p: PermissionSet, area: Area, action: Action, on: boolean): PermissionSet {
  const current = new Set(p[area] ?? [])
  if (on) {
    current.add(action)
    current.add('view') // anything else needs to see the part
  } else if (action === 'view') {
    current.clear() // without seeing a part nothing else makes sense
  } else {
    current.delete(action)
  }
  const next = { ...p }
  if (current.size === 0) delete next[area]
  else next[area] = ALLOWED[area].filter(a => current.has(a))
  return next
}

export function RoleEditor({ role, roles, onDone }: { role: EditableRole | null; roles: EditableRole[]; onDone: () => void }) {
  const router = useRouter()
  const [name, setName] = useState(role?.name ?? '')
  const [permissions, setPermissions] = useState<PermissionSet>(role?.permissions ?? {})
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function save() {
    setError(null)
    startTransition(async () => {
      const r = role ? await updateRole(role.id, { name, permissions }) : await createRole({ name, permissions })
      if (!r.ok) return setError(r.error)
      router.refresh()
      onDone()
    })
  }

  return (
    <div className="space-y-4 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1 space-y-1">
          <Label htmlFor="role-name">Nome del ruolo</Label>
          <Input id="role-name" value={name} onChange={e => setName(e.target.value)} placeholder="es. Magazzino" />
        </div>
        {!role && (
          <div className="space-y-1">
            <Label htmlFor="role-from">Parti da</Label>
            <select
              id="role-from"
              className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
              defaultValue=""
              onChange={e => setPermissions(roles.find(r => r.id === e.target.value)?.permissions ?? {})}
            >
              <option value="">Ruolo vuoto</option>
              {roles
                .filter(r => r.preset !== 'titolare')
                .map(r => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Parte del CRM</th>
              {ACTIONS.map(a => (
                <th key={a} className="px-2 py-2 text-center font-medium">
                  {ACTION_LABEL[a]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {AREAS.map(area => (
              <tr key={area} className="border-t">
                <th scope="row" className="py-2 pr-3 text-left font-medium">
                  {AREA_LABEL[area]}
                </th>
                {ACTIONS.map(a => (
                  <td key={a} className="px-2 py-2 text-center">
                    {ALLOWED[area].includes(a) ? (
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        aria-label={`${AREA_LABEL[area]}: ${ACTION_LABEL[a]}`}
                        checked={permissions[area]?.includes(a) ?? false}
                        onChange={e => setPermissions(p => toggle(p, area, a, e.target.checked))}
                      />
                    ) : (
                      <span className="text-muted-foreground" aria-hidden>
                        —
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-sm text-muted-foreground">
        “Inviare o accendere” vuol dire: inviare una campagna, approvare un’uscita della newsletter, accendere, mettere in pausa o spegnere un’automazione; dare
        un preventivo al cliente (per email o consegnato a mano), che da quel momento ha un numero e non si cambia più. Chi ha solo “Creare e modificare”
        prepara, e chi ha questo permesso fa partire.
      </p>
      <p className="text-sm text-muted-foreground">
        Report e dashboard: chi può “Vedere” apre quelli condivisi con il suo ruolo e può cambiare grafico e periodo per sé, senza salvare; “Creare e
        modificare” salva report e dashboard e decide chi li vede; “Esportare” scarica in Excel e come immagine. Ognuno vede solo i dati delle parti del CRM che
        il suo ruolo può vedere.
      </p>
      <p className="text-sm text-muted-foreground">
        Assistente IA: chi può modificare una cosa può farsi aiutare a modificarla (per esempio chi crea le campagne chiede le bozze, chi modifica i contatti
        sistema un elenco). L’assistente propone e basta: salva sempre la persona, con i permessi del suo ruolo. La chat Aiuto è per tutti.
      </p>
      <p className="text-sm text-muted-foreground">{roleSummary(permissions)}</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={save} disabled={pending}>
          Salva il ruolo
        </Button>
        <Button variant="ghost" onClick={onDone} disabled={pending}>
          Annulla
        </Button>
        {role && role.members === 0 && (
          <Button
            variant="outline"
            className="ml-auto"
            disabled={pending}
            onClick={() => {
              if (!confirm(`Cancellare il ruolo "${role.name}"?`)) return
              startTransition(async () => {
                const r = await deleteRole(role.id)
                if (!r.ok) return setError(r.error)
                router.refresh()
                onDone()
              })
            }}
          >
            Cancella il ruolo
          </Button>
        )}
      </div>
    </div>
  )
}
