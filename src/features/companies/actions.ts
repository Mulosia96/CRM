'use server'

import { revalidatePath } from 'next/cache'
import { withUserDb } from '@/db/client'
import { ok, type ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import type { CompanyInput } from './schema'
import { createCompanyFor, linkContactCompanyFor, listCompanies, unlinkContactCompanyFor, updateCompanyFor } from './service'

export async function createCompany(input: CompanyInput): Promise<ActionResult<{ id: string }>> {
  const result = await createCompanyFor(await currentServiceCtx(), input)
  if (result.ok) revalidatePath('/aziende')
  return result
}

export async function updateCompany(id: string, input: CompanyInput): Promise<ActionResult<{ id: string }>> {
  const result = await updateCompanyFor(await currentServiceCtx(), id, input)
  if (result.ok) revalidatePath(`/aziende/${id}`)
  return result
}

export async function linkContactCompany(
  contactId: string,
  companyId: string,
  role: string | null,
  isPrimary: boolean,
): Promise<ActionResult<null>> {
  const result = await linkContactCompanyFor(await currentServiceCtx(), contactId, companyId, role, isPrimary)
  revalidatePath(`/contatti/${contactId}`)
  revalidatePath(`/aziende/${companyId}`)
  return result
}

export async function unlinkContactCompany(contactId: string, companyId: string): Promise<ActionResult<null>> {
  const result = await unlinkContactCompanyFor(await currentServiceCtx(), contactId, companyId)
  revalidatePath(`/contatti/${contactId}`)
  revalidatePath(`/aziende/${companyId}`)
  return result
}

/** Company picker: first matches by name or VAT number. */
export async function findCompanies(q: string): Promise<ActionResult<{ id: string; name: string }[]>> {
  const ctx = await currentServiceCtx()
  const { rows } = await withUserDb(ctx.userId, tx => listCompanies(tx, ctx.accountId, { q, page: 1, pageSize: 8 }))
  return ok(rows.map(r => ({ id: r.id, name: r.name })))
}
