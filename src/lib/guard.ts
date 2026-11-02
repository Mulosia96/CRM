import 'server-only'
import { redirect } from 'next/navigation'
import { can, type Action, type Area } from '@/features/members/permissions'
import type { AppContext } from './context'

/** At the top of a page: a part the role cannot see shows "Non hai accesso", never empty data. */
export function guard(ctx: AppContext, area: Area, action: Action = 'view'): void {
  if (!can(ctx.role, area, action)) redirect('/accesso-negato')
}

/** Same, when any of the pairs is enough (e.g. orders seen from the orders page or from the cash desk). */
export function guardAny(ctx: AppContext, ...pairs: [Area, Action][]): void {
  if (!pairs.some(([area, action]) => can(ctx.role, area, action))) redirect('/accesso-negato')
}
