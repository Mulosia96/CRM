import 'server-only'
import type { z } from 'zod'
import type { AiTask } from '@/db/schema'
import { anthropicStructured } from './anthropic'
import { fakeStructured } from './fake'
import { AiError } from './errors'

// The AI behind the assistant (plan tappa 9, Task 1): Claude through the official SDK, or a fake that answers the
// same shapes for development and tests. The AI only proposes: every answer is a structured object that the CRM
// checks again before showing a preview. Nothing here touches the database.

export type ProviderName = 'anthropic' | 'fake'

/** The real AI only with a key; the fake one never in production unless asked for on purpose. */
export function aiProvider(): ProviderName | null {
  const wanted = process.env.AI_PROVIDER
  if (wanted === 'anthropic' || (wanted !== 'fake' && process.env.ANTHROPIC_API_KEY)) return process.env.ANTHROPIC_API_KEY ? 'anthropic' : null
  if (process.env.NODE_ENV === 'production' && wanted !== 'fake') return null
  return 'fake'
}

/** Whether the assistant can answer at all (key present, or the fake one). */
export function aiAvailable(): boolean {
  return aiProvider() !== null
}

export const DEFAULT_MODEL = 'claude-opus-5-5'

/** The model of a task: AI_MODEL for all, AI_HELP_MODEL only for the help chat (Simone may choose a cheaper one). */
export function modelFor(task: AiTask): string {
  if (task === 'help' && process.env.AI_HELP_MODEL) return process.env.AI_HELP_MODEL
  return process.env.AI_MODEL || DEFAULT_MODEL
}

export type AiImage = { mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string }

export type AiUse = { model: string; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }

export type StructuredRequest<T> = {
  task: AiTask
  /** Fixed instructions of the task: cached between requests, so nothing that changes goes in here. */
  system: string
  /** What changes: the request of the user and the data the task needs. */
  input: string
  schema: z.ZodType<T>
  images?: AiImage[]
  maxTokens?: number
  /** The answer of the fake AI for this input (development and tests). */
  fake: (input: string) => T
}

export async function askStructured<T>(r: StructuredRequest<T>): Promise<{ data: T; use: AiUse }> {
  const p = aiProvider()
  if (!p) throw new AiError('not_configured')
  return p === 'anthropic' ? anthropicStructured(r, modelFor(r.task)) : fakeStructured(r)
}

export { AiError }
