'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { addStageFor, archivePipelineFor, createPipelineFor, deleteStageFor, moveStageFor, renamePipelineFor, updateStageFor } from './pipelines'

async function done<T>(r: Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const out = await r
  revalidatePath('/trattative/impostazioni')
  revalidatePath('/trattative')
  return out
}

export async function createPipeline(name: string) {
  return done(createPipelineFor(await currentServiceCtx(), { name }))
}
export async function renamePipeline(id: string, name: string) {
  return done(renamePipelineFor(await currentServiceCtx(), id, { name }))
}
export async function archivePipeline(id: string) {
  return done(archivePipelineFor(await currentServiceCtx(), id))
}
export async function addStage(pipelineId: string, name: string) {
  return done(addStageFor(await currentServiceCtx(), pipelineId, { name }))
}
export async function updateStage(stageId: string, name: string, probability: number | null) {
  return done(updateStageFor(await currentServiceCtx(), stageId, { name, probability }))
}
export async function moveStage(stageId: string, direction: -1 | 1) {
  return done(moveStageFor(await currentServiceCtx(), stageId, direction))
}
export async function deleteStage(stageId: string, moveTo: string | null) {
  return done(deleteStageFor(await currentServiceCtx(), stageId, moveTo))
}
