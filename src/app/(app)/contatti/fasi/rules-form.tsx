'use client'

import { useState, useTransition } from 'react'
import { Switch } from '@/components/ui/switch'
import { saveStageRules } from '@/features/stages/actions'
import { ruleOn, STAGE_RULE_INFO, STAGE_RULES, type StageRule, type StageRules } from '@/features/stages/stages'

export function StageRulesForm({ initial, canEdit }: { initial: StageRules; canEdit: boolean }) {
  const [rules, setRules] = useState(() => Object.fromEntries(STAGE_RULES.map(r => [r, ruleOn(initial, r)])) as Record<StageRule, boolean>)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function toggle(key: StageRule, value: boolean) {
    const before = rules
    const next = { ...rules, [key]: value }
    setRules(next)
    setError(null)
    startTransition(async () => {
      const r = await saveStageRules(next)
      if (!r.ok) {
        setRules(before)
        setError(r.error)
      }
    })
  }

  return (
    <div className="space-y-3">
      {STAGE_RULES.map(key => (
        <div key={key} className="flex items-start justify-between gap-4 rounded-xl border bg-card p-4">
          <div>
            <p id={`rule-${key}`} className="font-medium">
              {STAGE_RULE_INFO[key].label}
            </p>
            <p className="text-sm text-muted-foreground">{STAGE_RULE_INFO[key].text}</p>
          </div>
          <Switch aria-labelledby={`rule-${key}`} checked={rules[key]} disabled={!canEdit || pending} onCheckedChange={v => toggle(key, v)} />
        </div>
      ))}
      {!canEdit && <p className="text-sm text-muted-foreground">Solo chi può cambiare le impostazioni accende o spegne queste regole.</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
