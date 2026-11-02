'use client'

import { useEffect, useState } from 'react'
import { useTheme } from 'next-themes'
import { savePreferences } from '@/features/preferences/actions'
import type { ThemeChoice } from '@/db/schema'
import { cn } from '@/lib/utils'

export const THEME_LABEL: Record<ThemeChoice, string> = { dark: 'Scuro', light: 'Chiaro', system: 'Automatico' }
const CHOICES: ThemeChoice[] = ['dark', 'light', 'system']

/** Current theme choice and how to change it: applied at once, saved in the profile. */
export function useThemeChoice(): { choice: ThemeChoice | null; choose: (t: ThemeChoice) => void } {
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the theme is known only in the browser
  useEffect(() => setMounted(true), [])
  return {
    choice: mounted ? ((theme as ThemeChoice | undefined) ?? null) : null,
    choose: t => {
      setTheme(t)
      void savePreferences({ theme: t })
    },
  }
}

/** Scuro / Chiaro / Automatico (design 2026-11-02 §3.1). */
export function ThemeSwitch({ className }: { className?: string }) {
  const { choice, choose } = useThemeChoice()
  return (
    <div role="group" aria-label="Tema" className={cn('flex gap-1 rounded-lg border bg-background p-0.5', className)}>
      {CHOICES.map(t => (
        <button
          key={t}
          type="button"
          aria-pressed={choice === t}
          onClick={() => choose(t)}
          className={cn(
            'flex-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring',
            choice === t && 'bg-card text-foreground shadow-sm',
          )}
        >
          {THEME_LABEL[t]}
        </button>
      ))}
    </div>
  )
}
