'use server'

import { revalidatePath } from 'next/cache'
import { currentServiceCtx } from '@/lib/service-ctx'
import { grantSupportFor, revokeSupportFor } from './access'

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
