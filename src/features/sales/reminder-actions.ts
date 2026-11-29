'use server'

import { revalidatePath } from 'next/cache'
import { currentServiceCtx } from '@/lib/service-ctx'
import { createReminderFor, deleteReminderFor, postponeReminderFor, setReminderDoneFor, updateReminderFor, type ReminderInput } from './reminders'

function refresh() {
  revalidatePath('/promemoria')
  revalidatePath('/inizio')
}

export async function createReminder(input: ReminderInput) {
  const r = await createReminderFor(await currentServiceCtx(), input)
  refresh()
  return r
}

export async function updateReminder(id: string, input: ReminderInput) {
  const r = await updateReminderFor(await currentServiceCtx(), id, input)
  refresh()
  return r
}

export async function setReminderDone(id: string, done: boolean) {
  const r = await setReminderDoneFor(await currentServiceCtx(), id, done)
  refresh()
  return r
}

export async function postponeReminder(id: string) {
  const r = await postponeReminderFor(await currentServiceCtx(), id)
  refresh()
  return r
}

export async function deleteReminder(id: string) {
  const r = await deleteReminderFor(await currentServiceCtx(), id)
  refresh()
  return r
}
