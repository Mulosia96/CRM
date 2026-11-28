import { Badge } from '@/components/ui/badge'
import type { AutomationKind, AutomationStatus } from '@/db/schema'

export const STATUS_LABEL: Record<AutomationStatus, string> = { draft: 'Bozza', active: 'Accesa', paused: 'In pausa', off: 'Spenta' }
export const KIND_LABEL: Record<AutomationKind, string> = { sequence: 'Sequenza', newsletter: 'Newsletter', trigger: 'Al verificarsi di qualcosa' }

const STATUS_CLASS: Record<AutomationStatus, string> = {
  draft: 'bg-secondary text-secondary-foreground',
  active: 'bg-success text-success-foreground',
  paused: 'bg-warning text-warning-foreground',
  off: 'border-border text-muted-foreground',
}

/** The state of an automation, coloured with the theme tokens (green on, orange paused). */
export function AutomationStatusBadge({ status }: { status: AutomationStatus }) {
  return (
    <Badge variant="outline" className={STATUS_CLASS[status]}>
      {STATUS_LABEL[status]}
    </Badge>
  )
}
