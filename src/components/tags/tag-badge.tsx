import { cn } from '@/lib/utils'

const COLOR_CLASS: Record<string, string> = {
  slate: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100',
  red: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  green: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200',
  teal: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200',
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200',
  violet: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200',
  pink: 'bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-200',
}

export const COLOR_NAME: Record<string, string> = {
  slate: 'Grigio',
  red: 'Rosso',
  amber: 'Giallo',
  green: 'Verde',
  teal: 'Verde acqua',
  blue: 'Blu',
  violet: 'Viola',
  pink: 'Rosa',
}

export function TagBadge({ name, color, className }: { name: string; color: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', COLOR_CLASS[color] ?? COLOR_CLASS.slate, className)}>
      {name}
    </span>
  )
}
