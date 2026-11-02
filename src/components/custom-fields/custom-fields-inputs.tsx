'use client'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { CustomFieldDef, CustomValue } from '@/features/custom-fields/validate'
import { formatDate } from '@/lib/format'

/** Values as the inputs hold them (strings; booleans as "sì"/"no"/""). */
export type CustomFormValues = Record<string, string>

export function toFormValues(defs: CustomFieldDef[], stored: Record<string, CustomValue>): CustomFormValues {
  const out: CustomFormValues = {}
  for (const d of defs) {
    const v = stored[d.key]
    if (v === null || v === undefined) out[d.key] = ''
    else if (d.type === 'boolean') out[d.key] = v ? 'sì' : 'no'
    else if (d.type === 'date') out[d.key] = formatDate(String(v))
    else if (d.type === 'number') out[d.key] = String(v).replace('.', ',')
    else out[d.key] = String(v)
  }
  return out
}

export function CustomFieldsInputs({
  defs,
  values,
  onChange,
}: {
  defs: CustomFieldDef[]
  values: CustomFormValues
  onChange: (values: CustomFormValues) => void
}) {
  if (defs.length === 0) return null
  return (
    <fieldset className="space-y-3 rounded-xl border bg-card p-3">
      <legend className="px-1 text-sm font-medium">Campi personalizzati</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        {defs.map(d => {
          const id = `custom-${d.key}`
          const set = (v: string) => onChange({ ...values, [d.key]: v })
          return (
            <div key={d.key} className="space-y-2">
              <Label htmlFor={id}>{d.label}</Label>
              {d.type === 'select' || d.type === 'boolean' ? (
                <select
                  id={id}
                  className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm"
                  value={values[d.key] ?? ''}
                  onChange={e => set(e.target.value)}
                >
                  <option value="">—</option>
                  {(d.type === 'boolean' ? ['sì', 'no'] : d.options).map(o => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  id={id}
                  value={values[d.key] ?? ''}
                  placeholder={d.type === 'date' ? 'gg/mm/aaaa' : undefined}
                  inputMode={d.type === 'number' ? 'decimal' : undefined}
                  onChange={e => set(e.target.value)}
                />
              )}
            </div>
          )
        })}
      </div>
    </fieldset>
  )
}
