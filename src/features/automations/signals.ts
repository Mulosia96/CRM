import "server-only";
import { sql } from "drizzle-orm";
import { adminDb } from "@/db/admin";

/** Something that happened in the database (written by the triggers of drizzle/0045). */
export type Signal = {
  id: number;
  accountId: string;
  kind: string;
  contactId: string;
  data: Record<string, unknown>;
  createdAt: Date;
};

type Row = {
  id: number;
  account_id: string;
  kind: string;
  contact_id: string;
  data: Record<string, unknown>;
  created_at: string | Date;
};

/**
 * Takes up to `batch` signals not processed yet, of every account, and marks them processed.
 * Skips the ones another worker holds: two workers never take the same signal.
 */
export async function takeSignals(
  batch = 500,
  now = new Date(),
): Promise<Signal[]> {
  const rows = (await adminDb.execute<Row>(sql`
    update automation_signals set processed_at = ${now.toISOString()}::timestamptz
    where id in (
      select id from automation_signals
      where processed_at is null
      order by id
      limit ${batch}
      for update skip locked
    )
    returning id, account_id, kind, contact_id, data, created_at`)) as unknown as Row[];
  return rows
    .map((r) => ({
      id: Number(r.id),
      accountId: r.account_id,
      kind: r.kind,
      contactId: r.contact_id,
      data: r.data ?? {},
      createdAt: new Date(r.created_at),
    }))
    .sort((a, b) => a.id - b.id);
}

/** Processed signals older than a week are deleted by the daily check. */
export async function purgeSignals(now = new Date()): Promise<number> {
  const rows = await adminDb.execute(
    sql`delete from automation_signals where processed_at is not null and processed_at < ${new Date(now.getTime() - 7 * 86_400_000).toISOString()}::timestamptz returning id`,
  );
  return (rows as unknown as unknown[]).length;
}
