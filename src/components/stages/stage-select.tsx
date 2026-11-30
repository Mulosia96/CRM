'use client'

import { Label } from '@/components/ui/label'
import { STAGE_HELP, STAGE_LABEL, STAGES, type Stage } from '@/features/stages/stages'

const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'

/** Fase del lead (tappa 10, Task 3), with what the chosen stage means under it. */
export function StageSelect({ id, value, onChange }: { id: string; value: Stage; onChange: (s: Stage) => void }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Fase</Label>
      <select id={id} className={selectClass} value={value} onChange={e => onChange(e.target.value as Stage)} aria-describedby={`${id}-help`}>
        {STAGES.map(s => (
          <option key={s} value={s}>
            {STAGE_LABEL[s]}
          </option>
        ))}
      </select>
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        {STAGE_HELP[value]}
      </p>
    </div>
  )
}
