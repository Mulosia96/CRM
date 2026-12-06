import { Badge } from '@/components/ui/badge'
import { STATE_LABEL, type ContractState } from '@/features/contracts/dates'

const VARIANT: Record<ContractState, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  draft: 'outline',
  active: 'secondary',
  expiring: 'default',
  to_renew: 'destructive',
  expired: 'outline',
  cancelled: 'outline',
}

export function ContractStateBadge({ state }: { state: ContractState }) {
  return <Badge variant={VARIANT[state]}>{STATE_LABEL[state]}</Badge>
}
