import { handleWebhook } from '@/features/billing/webhook'

/** Stripe calls this for every payment event (plan tappa 8, Task 4). The signature is the authentication. */
export async function POST(request: Request) {
  const { status, result } = await handleWebhook(await request.text(), request.headers.get('stripe-signature'))
  return Response.json({ result }, { status })
}
