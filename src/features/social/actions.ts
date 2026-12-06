'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import {
  addProductPhotoFor,
  backToDraftFor,
  confirmMediaFor,
  createPostFor,
  deleteMediaFor,
  deletePostFor,
  downloadLinksFor,
  markPublishedFor,
  moveMediaFor,
  movePostFor,
  prepareMediaUploadFor,
  saveStatsFor,
  skipPostFor,
  updatePostFor,
  type FileMeta,
  type PostInput,
} from './service'
import type { SocialChannel } from '@/db/schema'

function refresh(id?: string) {
  revalidatePath('/social')
  revalidatePath('/social/da-pubblicare')
  if (id) revalidatePath(`/social/${id}`)
}

export async function createPost(input: PostInput): Promise<ActionResult<{ id: string }>> {
  const r = await createPostFor(await currentServiceCtx(), input)
  refresh()
  return r
}

export async function updatePost(id: string, input: PostInput): Promise<ActionResult<null>> {
  const r = await updatePostFor(await currentServiceCtx(), id, input)
  refresh(id)
  return r
}

export async function movePost(id: string, to: string): Promise<ActionResult<{ before: string | null }>> {
  const r = await movePostFor(await currentServiceCtx(), id, to)
  refresh(id)
  return r
}

export async function deletePost(id: string): Promise<ActionResult<null>> {
  const r = await deletePostFor(await currentServiceCtx(), id)
  refresh()
  return r
}

export async function markPublished(id: string, input: { urls?: Partial<Record<SocialChannel, string>>; note?: string | null }): Promise<ActionResult<null>> {
  const r = await markPublishedFor(await currentServiceCtx(), id, input)
  refresh(id)
  return r
}

export async function skipPost(id: string, note?: string | null): Promise<ActionResult<null>> {
  const r = await skipPostFor(await currentServiceCtx(), id, note)
  refresh(id)
  return r
}

export async function backToDraft(id: string): Promise<ActionResult<null>> {
  const r = await backToDraftFor(await currentServiceCtx(), id)
  refresh(id)
  return r
}

export async function saveStats(
  id: string,
  input: { reach?: number | null; likes?: number | null; comments?: number | null; shares?: number | null },
): Promise<ActionResult<null>> {
  const r = await saveStatsFor(await currentServiceCtx(), id, input)
  refresh(id)
  return r
}

export async function prepareMediaUpload(postId: string, meta: FileMeta): Promise<ActionResult<{ path: string; token: string }>> {
  return prepareMediaUploadFor(await currentServiceCtx(), postId, meta)
}

export async function confirmMedia(postId: string, path: string, meta: FileMeta): Promise<ActionResult<{ id: string }>> {
  const r = await confirmMediaFor(await currentServiceCtx(), postId, path, meta)
  refresh(postId)
  return r
}

export async function addProductPhoto(postId: string, productId: string): Promise<ActionResult<{ id: string }>> {
  const r = await addProductPhotoFor(await currentServiceCtx(), postId, productId)
  refresh(postId)
  return r
}

export async function deleteMedia(postId: string, mediaId: string): Promise<ActionResult<null>> {
  const r = await deleteMediaFor(await currentServiceCtx(), mediaId)
  refresh(postId)
  return r
}

export async function moveMedia(postId: string, order: string[]): Promise<ActionResult<null>> {
  const r = await moveMediaFor(await currentServiceCtx(), postId, order)
  refresh(postId)
  return r
}

export async function downloadLinks(postId: string): Promise<ActionResult<{ name: string; url: string }[]>> {
  return downloadLinksFor(await currentServiceCtx(), postId)
}
