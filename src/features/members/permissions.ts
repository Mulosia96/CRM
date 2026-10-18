import { fail, type ActionResult } from '@/lib/action-result'

export type Role = 'owner' | 'collaborator'

export const PERMISSIONS = ['export', 'bulk_delete', 'manage_members', 'manage_settings', 'erase_person'] as const
export type Permission = (typeof PERMISSIONS)[number]

/** Everything in PERMISSIONS is reserved to the owner (design §5.1). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- every permission is owner-only today
export function can(role: Role, permission: Permission): boolean {
  return role === 'owner'
}

export function requirePermission(ctx: { role: Role }, p: Permission): ActionResult<never> | null {
  return can(ctx.role, p) ? null : fail('Questa azione è riservata al titolare', 'forbidden')
}
