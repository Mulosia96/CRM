'use server'

import { revalidatePath } from 'next/cache'
import type { TaskStatus } from '@/db/schema'
import { currentServiceCtx } from '@/lib/service-ctx'
import { createTaskFor, deleteTaskFor, moveTaskFor, moveTasksFor, updateTaskFor, type TaskInput } from './service'

function refresh() {
  revalidatePath('/attivita')
  revalidatePath('/inizio')
}

export async function createTask(input: TaskInput) {
  const r = await createTaskFor(await currentServiceCtx(), input)
  refresh()
  return r
}

export async function updateTask(id: string, input: TaskInput) {
  const r = await updateTaskFor(await currentServiceCtx(), id, input)
  refresh()
  return r
}

export async function moveTask(id: string, status: TaskStatus, position?: number) {
  const r = await moveTaskFor(await currentServiceCtx(), id, status, position)
  refresh()
  return r
}

export async function moveTasks(ids: string[], status: TaskStatus) {
  const r = await moveTasksFor(await currentServiceCtx(), ids, status)
  refresh()
  return r
}

export async function deleteTask(id: string) {
  const r = await deleteTaskFor(await currentServiceCtx(), id)
  refresh()
  return r
}
