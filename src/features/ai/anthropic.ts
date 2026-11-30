import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { z } from 'zod/v4'
import type { AiUse, StructuredRequest } from './provider'
import { AiError } from './errors'

// Claude through the official SDK (plan tappa 9, Task 1). The key stays on the server (ANTHROPIC_API_KEY) and never
// goes in a log. Structured outputs give an object that matches the schema; the fixed instructions are cached;
// the server-side fallback lets another model answer when the first one declines.

let client: Anthropic | null = null
function anthropic(): Anthropic {
  client ??= new Anthropic({ maxRetries: 2, timeout: 120_000 })
  return client
}

/** Models with the server-side fallback (Haiku has none). */
const hasFallback = (model: string) => !model.startsWith('claude-haiku')

export async function anthropicStructured<T>(r: StructuredRequest<T>, model: string): Promise<{ data: T; use: AiUse }> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...(r.images ?? []).map(i => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: i.mediaType, data: i.data } })),
    { type: 'text' as const, text: r.input },
  ]
  let res
  try {
    res = await anthropic().beta.messages.parse({
      model,
      max_tokens: r.maxTokens ?? 16000,
      ...(hasFallback(model) && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
      system: [{ type: 'text', text: r.system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content }],
      output_config: { format: betaZodOutputFormat(r.schema as unknown as z.ZodType<T>) },
    })
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new AiError('busy')
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError('not_configured')
    if (e instanceof Anthropic.APIError || e instanceof Anthropic.APIConnectionError) throw new AiError('unavailable')
    // A reply that does not match the schema.
    throw new AiError('invalid')
  }
  if (res.stop_reason === 'refusal') throw new AiError('refused')
  if (res.stop_reason === 'max_tokens') throw new AiError('truncated')
  const data = res.parsed_output
  if (data === null || data === undefined) throw new AiError('invalid')
  const u = res.usage
  return {
    data: data as T,
    use: {
      model: res.model,
      inputTokens: u.input_tokens,
      outputTokens: u.output_tokens,
      cacheReadTokens: u.cache_read_input_tokens ?? 0,
      cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    },
  }
}
