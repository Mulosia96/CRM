import 'server-only'
import { and, eq, sql, type SQL } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { contacts } from '@/db/schema'
import { filterWhere } from '@/features/segments/service'
import { isGroup, type FilterCondition, type FilterGroup } from '@/features/segments/types'

// The condition of an "if… then…" on one person (design §6.3): the segment fields plus the person's emails in this
// automation and what made them enter.

export type ConditionSubject = {
  accountId: string
  contactId: string
  enrollmentId: string
  context: Record<string, unknown>
}

const truthy = (v: unknown) => v === true || v === 'true' || v === 1 || v === '1'

/** The emails of this enrollment, the last one queued first (the "previous email"). */
function previousEmail(subject: ConditionSubject, column: 'first_click_at' | 'opened_at'): SQL {
  return sql`coalesce((select ${sql.raw(column)} is not null from email_messages
    where enrollment_id = ${subject.enrollmentId} order by queued_at desc limit 1), false)`
}

function contextCondition(c: FilterCondition, context: Record<string, unknown>): boolean {
  const key = c.field.slice('enrollment.context.'.length)
  const v = context[key]
  const empty = v === undefined || v === null || v === ''
  switch (c.op) {
    case 'is_empty':
      return empty
    case 'is_not_empty':
      return !empty
    case 'eq':
      return !empty && String(v) === String(c.value)
    case 'neq':
      return empty || String(v) !== String(c.value)
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      const a = Number(v)
      const b = Number(c.value)
      if (!Number.isFinite(a) || !Number.isFinite(b)) return false
      return c.op === 'gt' ? a > b : c.op === 'gte' ? a >= b : c.op === 'lt' ? a < b : a <= b
    }
    default:
      return false
  }
}

async function conditionSql(tx: Tx, subject: ConditionSubject, c: FilterCondition | FilterGroup): Promise<SQL> {
  if (isGroup(c)) return groupSql(tx, subject, c)
  if (c.field === 'email.clicked_previous' || c.field === 'email.opened_previous') {
    const happened = previousEmail(subject, c.field === 'email.clicked_previous' ? 'first_click_at' : 'opened_at')
    const wanted = c.op === 'neq' ? !truthy(c.value) : truthy(c.value)
    return wanted ? happened : sql`not ${happened}`
  }
  if (c.field.startsWith('enrollment.context.')) return contextCondition(c, subject.context) ? sql`true` : sql`false`
  // Without a role: the automation was checked with the role of who switched it on.
  return filterWhere(tx, subject.accountId, 'contact', { match: 'all', conditions: [c] })
}

async function groupSql(tx: Tx, subject: ConditionSubject, g: FilterGroup): Promise<SQL> {
  if (g.conditions.length === 0) return sql`true`
  const parts: SQL[] = []
  for (const c of g.conditions) parts.push(sql`(${await conditionSql(tx, subject, c)})`)
  return sql.join(parts, g.match === 'all' ? sql` and ` : sql` or `)
}

/** True when the person meets the condition now. */
export async function evaluateCondition(tx: Tx, subject: ConditionSubject, condition: FilterGroup): Promise<boolean> {
  const where = await groupSql(tx, subject, condition)
  const [row] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.accountId, subject.accountId), eq(contacts.id, subject.contactId), where))
  return !!row
}
