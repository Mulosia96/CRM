import 'server-only'
import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { withMailDb, type Tx } from '@/db/client'
import { automationRunsState, automations, automationSegmentSeen, contacts } from '@/db/schema'
import { segmentWhere } from '@/features/segments/service'
import { enroll, type AutomationRow } from './engine'
import { triggerSchema } from './schema'

// "When a person enters a segment" (and sequences sent to a segment): once an hour, who is new in the segment
// since the last look enters. When the automation is switched on, who is already in the segment does not enter.

const CHUNK = 500

async function membersNow(tx: Tx, accountId: string, segmentIds: string[]): Promise<Set<string>> {
  const ids = new Set<string>()
  for (const segmentId of segmentIds) {
    const where = await segmentWhere(tx, accountId, segmentId)
    const rows = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.accountId, accountId), isNull(contacts.deletedAt), where))
    for (const r of rows) ids.add(r.id)
  }
  return ids
}

/** The segments an automation watches, or null when it does not start from a segment. */
function watchedSegments(a: AutomationRow): string[] | null {
  const t = triggerSchema.safeParse(a.trigger)
  if (!t.success) return null
  if (t.data.type === 'segment_entered') return [t.data.segmentId]
  if (a.kind === 'sequence' && t.data.type === 'audience' && t.data.segments.length > 0) return t.data.segments
  return null
}

/** One automation: compares the segment with the last look, makes the new people enter, keeps the new look. */
export async function syncAutomationSegment(a: AutomationRow, now: Date): Promise<number> {
  const segments = watchedSegments(a)
  if (!segments) return 0
  // The look is redone from zero at every switch on (activated_at changes): the people already inside do not enter.
  const key = `segments:${a.id}`
  const stamp = a.activatedAt?.toISOString() ?? ''
  const [state] = await adminDb.select().from(automationRunsState).where(eq(automationRunsState.key, key))
  const firstLook = state?.value !== stamp

  return withMailDb(a.accountId, async tx => {
    const members = await membersNow(tx, a.accountId, segments)
    if (firstLook) await tx.delete(automationSegmentSeen).where(eq(automationSegmentSeen.automationId, a.id))
    const seen = new Set(
      (await tx.select({ id: automationSegmentSeen.contactId }).from(automationSegmentSeen).where(eq(automationSegmentSeen.automationId, a.id))).map(r => r.id),
    )
    const fresh = [...members].filter(id => !seen.has(id))
    const left = [...seen].filter(id => !members.has(id))
    let entered = 0
    if (!firstLook) {
      for (const id of fresh) if ((await enroll(tx, a, id, { via: 'segment', now })) === 'entered') entered++
    }
    for (let i = 0; i < fresh.length; i += CHUNK)
      await tx
        .insert(automationSegmentSeen)
        .values(fresh.slice(i, i + CHUNK).map(contactId => ({ automationId: a.id, contactId, accountId: a.accountId })))
        .onConflictDoNothing()
    // Who left the segment can enter again when they come back (if the re-entry rule allows it).
    for (let i = 0; i < left.length; i += CHUNK)
      await tx
        .delete(automationSegmentSeen)
        .where(and(eq(automationSegmentSeen.automationId, a.id), inArray(automationSegmentSeen.contactId, left.slice(i, i + CHUNK))))
    if (firstLook)
      await adminDb
        .insert(automationRunsState)
        .values({ key, value: stamp, updatedAt: now })
        .onConflictDoUpdate({ target: automationRunsState.key, set: { value: stamp, updatedAt: now } })
    return entered
  })
}

/** Every automation switched on that starts from a segment. */
export async function syncAutomationSegments(now: Date): Promise<number> {
  const active = await adminDb
    .select()
    .from(automations)
    .where(
      and(
        eq(automations.status, 'active'),
        sql`${automations.trigger}->>'type' in ('segment_entered', 'audience')`,
        sql`public.account_writable(${automations.accountId})`,
      ),
    )
  let entered = 0
  for (const a of active) {
    try {
      entered += await syncAutomationSegment(a, now)
    } catch (e) {
      // A segment that no longer works (a deleted field…) is skipped: the others go on.
      console.error(`[automazioni] segmento non controllato per ${a.id}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return entered
}

/** Once an hour (the hour done is written in automation_runs_state, so a restart or a second worker does not repeat it). */
export async function maybeSyncSegments(now: Date): Promise<boolean> {
  const hour = now.toISOString().slice(0, 13)
  const claimed = await adminDb
    .insert(automationRunsState)
    .values({ key: 'segments', value: hour, updatedAt: now })
    .onConflictDoUpdate({ target: automationRunsState.key, set: { value: hour, updatedAt: now }, setWhere: sql`${automationRunsState.value} < ${hour}` })
    .returning({ key: automationRunsState.key })
  if (claimed.length === 0) return false
  await syncAutomationSegments(now)
  return true
}
