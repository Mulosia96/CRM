'use client'

import { useState, useTransition } from 'react'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { updateModules } from '@/features/accounts/actions'
import { MODULE_INFO, type Modules } from '@/features/accounts/modules'

export function ModulesForm({ initial, canEdit }: { initial: Modules; canEdit: boolean }) {
  const [modules, setModules] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function toggle(key: keyof Modules, value: boolean) {
    const next = { ...modules, [key]: value }
    setModules(next)
    setError(null)
    startTransition(async () => {
      const result = await updateModules(next)
      if (!result.ok) {
        setModules(modules)
        setError(result.error)
      }
    })
  }

  return (
    <div className="space-y-3">
      {(Object.keys(MODULE_INFO) as (keyof Modules)[]).map(key => (
        <div key={key} className="flex items-start justify-between gap-4 rounded-md border p-4">
          <div>
            <Label htmlFor={`module-${key}`} className="text-base">
              {MODULE_INFO[key].label}
            </Label>
            <p className="text-sm text-muted-foreground">{MODULE_INFO[key].description}</p>
          </div>
          <Switch
            id={`module-${key}`}
            checked={modules[key]}
            disabled={!canEdit || pending}
            onCheckedChange={v => toggle(key, v)}
          />
        </div>
      ))}
      {!canEdit && <p className="text-sm text-muted-foreground">Solo il titolare può cambiare queste impostazioni.</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
