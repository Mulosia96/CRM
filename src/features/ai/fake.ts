import 'server-only'
import type { StructuredRequest, AiUse } from './provider'
import { AiError } from './errors'

// The fake AI (plan tappa 9, Task 1): the answer of each task comes from the task itself (`fake`), so it has the
// same shape as the real one. Markers in the input make it fail like the real one would, for the tests.

export const FAKE_MODEL = 'finto'

export async function fakeStructured<T>(r: StructuredRequest<T>): Promise<{ data: T; use: AiUse }> {
  const text = r.input
  if (text.includes('[[rifiuta]]')) throw new AiError('refused')
  if (text.includes('[[occupato]]')) throw new AiError('busy')
  if (text.includes('[[errore]]')) throw new AiError('unavailable')
  if (text.includes('[[troncata]]')) throw new AiError('truncated')
  const raw = text.includes('[[non valida]]') ? ({ sbagliato: true } as unknown) : r.fake(text)
  const parsed = r.schema.safeParse(raw)
  if (!parsed.success) throw new AiError('invalid')
  const use: AiUse = { model: FAKE_MODEL, inputTokens: Math.ceil((r.system.length + text.length) / 4), outputTokens: Math.ceil(JSON.stringify(raw).length / 4), cacheReadTokens: 0, cacheWriteTokens: 0 }
  return { data: parsed.data, use }
}
