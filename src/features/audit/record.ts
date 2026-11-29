import 'server-only'
import { and, desc, eq, lt } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { auditLog, type AuditAction } from '@/db/schema'

export type { AuditAction }

export async function recordAudit(
  tx: Tx,
  e: {
    accountId: string
    actorUserId: string | null
    action: AuditAction
    entityType?: string
    entityId?: string
    details?: Record<string, unknown>
  },
): Promise<void> {
  await tx.insert(auditLog).values({
    accountId: e.accountId,
    actorUserId: e.actorUserId,
    action: e.action,
    entityType: e.entityType ?? null,
    entityId: e.entityId ?? null,
    details: e.details ?? {},
  })
}

export type AuditEntry = {
  id: string
  action: AuditAction
  actorUserId: string | null
  entityType: string | null
  entityId: string | null
  details: Record<string, unknown>
  createdAt: Date
}

/** Newest first, 50 at a time; `before` is the createdAt of the last entry already shown. */
export async function listAudit(tx: Tx, accountId: string, opts: { action?: AuditAction; before?: Date } = {}): Promise<AuditEntry[]> {
  return tx
    .select({
      id: auditLog.id,
      action: auditLog.action,
      actorUserId: auditLog.actorUserId,
      entityType: auditLog.entityType,
      entityId: auditLog.entityId,
      details: auditLog.details,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.accountId, accountId),
        opts.action ? eq(auditLog.action, opts.action) : undefined,
        opts.before ? lt(auditLog.createdAt, opts.before) : undefined,
      ),
    )
    .orderBy(desc(auditLog.createdAt))
    .limit(50)
}
