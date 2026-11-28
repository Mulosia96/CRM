import { Badge } from '@/components/ui/badge'
import type { CampaignStatus } from '@/db/schema'
import { formatDateTime } from '@/lib/format'

/** The state of a campaign in words: "Programmata per 29/03 10:00"; a due one already says "In invio". */
export function campaignStatusLabel(c: { status: CampaignStatus; scheduledAt: Date | null; sentAt: Date | null }, now = new Date()): string {
  switch (c.status) {
    case 'draft':
      return 'Bozza'
    case 'scheduled':
      return c.scheduledAt && c.scheduledAt.getTime() > now.getTime() ? `Programmata per ${formatDateTime(c.scheduledAt)}` : 'In invio'
    case 'sending':
      return 'In invio'
    case 'sent':
      return 'Inviata'
    case 'cancelled':
      return 'Annullata'
    case 'skipped':
      return 'Saltata'
  }
}

/** A scheduled campaign whose time has not come yet (it can still be cancelled). */
export function isWaiting(c: { status: CampaignStatus; scheduledAt: Date | null }, now = new Date()): boolean {
  return c.status === 'scheduled' && !!c.scheduledAt && c.scheduledAt.getTime() > now.getTime()
}

export function CampaignStatusBadge(props: { status: CampaignStatus; scheduledAt: Date | null; sentAt: Date | null }) {
  return <Badge variant={props.status === 'sent' ? 'default' : props.status === 'draft' ? 'secondary' : 'outline'}>{campaignStatusLabel(props)}</Badge>
}
