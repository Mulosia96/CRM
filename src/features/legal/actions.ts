'use server'

import { revalidatePath } from 'next/cache'
import { currentServiceCtx } from '@/lib/service-ctx'
import { acceptLegalFor } from './acceptance'

export async function acceptLegal() {
  const r = await acceptLegalFor(await currentServiceCtx())
  if (r.ok) revalidatePath('/', 'layout')
  return r
}
