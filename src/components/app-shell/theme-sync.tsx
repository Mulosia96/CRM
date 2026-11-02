'use client'

import { useEffect } from 'react'
import { useTheme } from 'next-themes'
import type { ThemeChoice } from '@/db/schema'

/**
 * The theme saved in the profile wins over the one remembered by this browser, so the choice
 * follows the person to a new device.
 */
export function ThemeSync({ saved }: { saved: ThemeChoice }) {
  const { theme, setTheme } = useTheme()
  useEffect(() => {
    if (theme !== saved) setTheme(saved)
    // Only when the saved value changes (first load, or after switching account/user).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved])
  return null
}
