'use server'

import { revalidatePath } from 'next/cache'
import { currentServiceCtx } from '@/lib/service-ctx'
import { saveBusinessFor, type BusinessInput } from './business'

export async function saveBusiness(input: BusinessInput) {
  const r = await saveBusinessFor(await currentServiceCtx(), input)
  revalidatePath('/impostazioni/attivita')
  return r
}
