import 'server-only'
import { applyBillingChange, type ApplyResult } from './apply'
import { toBillingChange } from './events'
import { stripe, webhookSecret } from './provider'

export type WebhookResult = { status: 200 | 400 | 500; result: ApplyResult | 'ignored' | 'bad_signature' | 'not_configured' }

/** Checks the signature of a Stripe webhook and applies the event once (plan tappa 8, Task 4). */
export async function handleWebhook(body: string, signature: string | null): Promise<WebhookResult> {
  const secret = webhookSecret()
  if (!secret) return { status: 500, result: 'not_configured' }
  let event: { id: string; type: string; created: number; data: { object: unknown } }
  try {
    event = stripe().webhooks.constructEvent(body, signature ?? '', secret)
  } catch {
    return { status: 400, result: 'bad_signature' }
  }
  const change = toBillingChange(event)
  if (!change) return { status: 200, result: 'ignored' }
  return { status: 200, result: await applyBillingChange(change) }
}
