import 'server-only'
import { eq } from 'drizzle-orm'
import { notFound } from 'next/navigation'
import { adminDb } from '@/db/admin'
import { platformAdmins } from '@/db/schema'
import { getAuthUser } from '@/lib/context'

// Simone's panel (plan tappa 8, Task 9): only the users in platform_admins. For everyone else it does not exist (404).

export async function isPlatformAdmin(userId: string): Promise<boolean> {
  const [r] = await adminDb.select({ id: platformAdmins.userId }).from(platformAdmins).where(eq(platformAdmins.userId, userId))
  return !!r
}

/** Pages and server actions of the panel start here. */
export async function requireAdmin(): Promise<{ userId: string; email: string }> {
  const user = await getAuthUser()
  if (!user || !(await isPlatformAdmin(user.id))) notFound()
  return { userId: user.id, email: user.email }
}
