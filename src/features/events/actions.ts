'use server'

import { revalidatePath } from 'next/cache'
import type { EventPersonStatus } from '@/db/schema'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { addOccasionFor, deleteOccasionFor } from './own-occasions'
import {
  createEventFor,
  deleteEventFor,
  inviteToEventFor,
  quickAddPersonFor,
  removeEventPersonFor,
  setEventListFor,
  setEventPersonFor,
  updateEventFor,
  type EventInput,
} from './service'

export async function createEvent(input: EventInput): Promise<ActionResult<{ id: string }>> {
  const r = await createEventFor(await currentServiceCtx(), input)
  if (r.ok) revalidatePath('/eventi')
  return r
}

export async function updateEvent(id: string, input: EventInput): Promise<ActionResult<null>> {
  const r = await updateEventFor(await currentServiceCtx(), id, input)
  if (r.ok) revalidatePath(`/eventi/${id}`)
  return r
}

export async function deleteEvent(id: string): Promise<ActionResult<null>> {
  const r = await deleteEventFor(await currentServiceCtx(), id)
  if (r.ok) revalidatePath('/eventi')
  return r
}

export async function setEventPerson(eventId: string, contactId: string, status: EventPersonStatus): Promise<ActionResult<null>> {
  const r = await setEventPersonFor(await currentServiceCtx(), eventId, contactId, status)
  if (r.ok) revalidatePath(`/eventi/${eventId}`)
  return r
}

export async function removeEventPerson(eventId: string, contactId: string): Promise<ActionResult<null>> {
  const r = await removeEventPersonFor(await currentServiceCtx(), eventId, contactId)
  if (r.ok) revalidatePath(`/eventi/${eventId}`)
  return r
}

export async function quickAddPerson(
  eventId: string,
  input: { name: string; phone?: string; email?: string; consentEmail?: boolean },
): Promise<ActionResult<{ contactId: string; created: boolean }>> {
  const r = await quickAddPersonFor(await currentServiceCtx(), eventId, input)
  if (r.ok) revalidatePath(`/eventi/${eventId}`)
  return r
}

export async function addOccasion(input: { name: string; month: number; day: number }): Promise<ActionResult<{ id: string }>> {
  const r = await addOccasionFor(await currentServiceCtx(), input)
  if (r.ok) revalidatePath('/eventi/occasioni')
  return r
}

export async function deleteOccasion(id: string): Promise<ActionResult<null>> {
  const r = await deleteOccasionFor(await currentServiceCtx(), id)
  if (r.ok) revalidatePath('/eventi/occasioni')
  return r
}

export async function setEventList(eventId: string, listId: string | null): Promise<ActionResult<null>> {
  const r = await setEventListFor(await currentServiceCtx(), eventId, listId)
  if (r.ok) revalidatePath(`/eventi/${eventId}`)
  return r
}

export async function inviteToEvent(eventId: string, from: { listId: string } | { segmentId: string }): Promise<ActionResult<{ added: number; already: number }>> {
  const r = await inviteToEventFor(await currentServiceCtx(), eventId, from)
  if (r.ok) revalidatePath(`/eventi/${eventId}`)
  return r
}
