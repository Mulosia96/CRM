'use server'

import { revalidatePath } from 'next/cache'
import { currentServiceCtx } from '@/lib/service-ctx'
import { requireAdmin } from '@/features/admin/guard'
import { getAppContext } from '@/lib/context'
import { grantSupportFor, revokeSupportFor } from './access'
import { createTicketFor, replyToTicket } from './tickets'

export async function grantSupport() {
  const r = await grantSupportFor(await currentServiceCtx())
  revalidatePath('/', 'layout')
  return r.ok ? { ok: true as const, data: { expiresAt: r.data.expiresAt.toISOString() } } : r
}

export async function revokeSupport() {
  const r = await revokeSupportFor(await currentServiceCtx())
  revalidatePath('/', 'layout')
  return r
}

export async function createTicket(input: unknown) {
  const ctx = await getAppContext()
  return createTicketFor({ userId: ctx.userId, accountId: ctx.account.id, email: ctx.email, accountName: ctx.account.name }, input)
}

export async function adminReplyTicket(id: string, body: string, close: boolean) {
  await requireAdmin()
  const r = await replyToTicket(id, body, close)
  revalidatePath(`/pannello/segnalazioni/${id}`)
  return r
}
