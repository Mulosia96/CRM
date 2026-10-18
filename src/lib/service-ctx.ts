import 'server-only'
import type { Role } from '@/features/members/permissions'
import { getAppContext } from './context'

/** Who is acting and in which account: the first argument of every feature service. */
export type ServiceCtx = { userId: string; accountId: string; role: Role }

export async function currentServiceCtx(): Promise<ServiceCtx> {
  const ctx = await getAppContext()
  return { userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }
}
