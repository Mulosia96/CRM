import 'server-only'
import { sql } from 'drizzle-orm'
import { adminDb } from '@/db/admin'
import { romeDay, utcToRomeLocal } from '@/lib/rome-time'

// The notice of the due day (plan tappa 10, Task 5): from 8:00 Rome time, once per task and day, to who has it.
// Run at every turn of the worker: a task already noticed today is marked and not noticed again.

export const TASK_NOTICE_HOUR = 8

export async function noticeDueTasks(now: Date): Promise<number> {
  if (Number(utcToRomeLocal(now).slice(11, 13)) < TASK_NOTICE_HOUR) return 0
  const today = romeDay(now)
  const rows = (await adminDb.execute(sql`
    with due as (
      update tasks t set due_notified_on = ${today}::date
      from memberships m
      where m.account_id = t.account_id and m.user_id = t.assigned_user_id
        and t.due_on = ${today}::date and t.status <> 'done' and t.due_notified_on is null
        and public.account_writable(t.account_id)
      returning t.id, t.account_id, t.assigned_user_id, t.title, t.due_time
    )
    insert into notifications (account_id, user_id, title, body, href)
    select account_id, assigned_user_id,
      case when due_time is null then 'Attività da fare oggi' else 'Attività da fare oggi alle ' || due_time end,
      title, '/attivita?apri=' || id
    from due
    returning id`)) as unknown as { id: string }[]
  return rows.length
}
