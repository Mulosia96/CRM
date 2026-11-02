import 'server-only'
import type { RoleGrant as Role } from '@/features/members/permissions'
import { getAppContext } from './context'

/**
 * Context of *Tx functions that run both for a signed-in user and for a connected site
 * (userId null: created_by / recorded_by / actor stay empty).
 */
export type TxCtx = { accountId: string; userId: string | null }

/** Who is acting and in which account: the first argument of every feature service. */
export type ServiceCtx = { userId: string; accountId: string; role: Role }

export async function currentServiceCtx(): Promise<ServiceCtx> {
  const ctx = await getAppContext()
  return { userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }
}
