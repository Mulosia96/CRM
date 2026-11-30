import 'server-only'
import type { ServiceCtx } from '@/lib/service-ctx'
import { aiRoomFor, type AiRoom } from './credits'
import { aiAvailable } from './provider'
import { aiEnabledFor } from './run'

/**
 * What the pages need to know about the assistant (plan tappa 9, Task 4):
 * - `show`: the "Fatti aiutare" buttons are shown (AI ready, on for the account, in the plan, account writable);
 * - `upsell`: the plan has no assistant (Base): the owner sees where to get it.
 */
export type AssistantState = { available: boolean; enabled: boolean; inPlan: boolean; show: boolean; upsell: boolean; room: AiRoom }

export async function assistantStateFor(ctx: Pick<ServiceCtx, 'accountId' | 'role'>): Promise<AssistantState> {
  const [room, enabled] = await Promise.all([aiRoomFor(ctx.accountId), aiEnabledFor(ctx.accountId)])
  const available = aiAvailable()
  const inPlan = room.limit !== 0
  return { available, enabled, inPlan, room, show: available && enabled && inPlan && !ctx.role.readOnly, upsell: available && !inPlan }
}
