'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import {
  addContractFileFor,
  cancelContractFor,
  contractFileUrlFor,
  createContractFor,
  deleteContractFileFor,
  deleteContractFor,
  renewContractFor,
  reopenContractFor,
  updateContractFor,
  type ContractInput,
} from './service'

function refresh(id?: string) {
  revalidatePath('/contratti')
  if (id) revalidatePath(`/contratti/${id}`)
}

export async function createContract(input: ContractInput): Promise<ActionResult<{ id: string }>> {
  const r = await createContractFor(await currentServiceCtx(), input)
  refresh()
  return r
}

export async function updateContract(id: string, input: ContractInput): Promise<ActionResult<null>> {
  const r = await updateContractFor(await currentServiceCtx(), id, input)
  refresh(id)
  return r
}

export async function renewContract(id: string): Promise<ActionResult<{ endsOn: string }>> {
  const r = await renewContractFor(await currentServiceCtx(), id)
  refresh(id)
  return r
}

export async function cancelContract(id: string, input: { on: string; reason?: string | null }): Promise<ActionResult<null>> {
  const r = await cancelContractFor(await currentServiceCtx(), id, input)
  refresh(id)
  return r
}

export async function reopenContract(id: string): Promise<ActionResult<null>> {
  const r = await reopenContractFor(await currentServiceCtx(), id)
  refresh(id)
  return r
}

export async function deleteContract(id: string): Promise<ActionResult<null>> {
  const r = await deleteContractFor(await currentServiceCtx(), id)
  refresh()
  return r
}

export async function addContractFile(contractId: string, data: FormData): Promise<ActionResult<{ id: string }>> {
  const file = data.get('file')
  if (!(file instanceof File)) return { ok: false, error: 'Scegli un file', code: 'invalid' }
  const r = await addContractFileFor(await currentServiceCtx(), contractId, file)
  refresh(contractId)
  return r
}

export async function contractFileUrl(fileId: string): Promise<ActionResult<{ url: string }>> {
  return contractFileUrlFor(await currentServiceCtx(), fileId)
}

export async function deleteContractFile(contractId: string, fileId: string): Promise<ActionResult<null>> {
  const r = await deleteContractFileFor(await currentServiceCtx(), fileId)
  refresh(contractId)
  return r
}
