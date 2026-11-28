import { sql, type SQL } from 'drizzle-orm'
import { emailMessages } from '@/db/schema'

// What happened to an email: the same rules for the results of campaigns and automations and for the reports.

export type Outcome = 'sent' | 'delivered' | 'opened' | 'clicked' | 'bounced' | 'unsubscribed' | 'complained' | 'skipped' | 'failed' | 'interrupted'

const LEFT = sql`${emailMessages.status} in ('sent','delivered','bounced','complained')`

export const OUTCOME_FILTER: Record<Outcome, SQL> = {
  sent: LEFT,
  delivered: sql`${emailMessages.status} in ('delivered','complained')`,
  opened: sql`${emailMessages.openedAt} is not null`,
  clicked: sql`${emailMessages.firstClickAt} is not null`,
  bounced: sql`${emailMessages.status} = 'bounced'`,
  unsubscribed: sql`${emailMessages.unsubscribedAt} is not null`,
  complained: sql`${emailMessages.status} = 'complained'`,
  skipped: sql`${emailMessages.status} = 'skipped'`,
  failed: sql`${emailMessages.status} = 'failed'`,
  interrupted: sql`${emailMessages.status} = 'interrupted'`,
}
