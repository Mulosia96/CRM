import { recordVisit } from '@/features/landing/service'
import { channelFromUtm } from '@/features/social/channels'
import { recordPostVisit } from '@/features/social/service'
import { visitSource } from '@/features/sites/forms'
import { clientIp } from '@/features/sites/form-limits'
import { rateLimit } from '@/lib/rate-limit'

// A visit of a landing page (tappa 13, Task 7): no cookie read here, no address kept. Bots without JavaScript never
// call it; the ones that say who they are are left out; at most 30 a minute from one address.
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse|pingdom|curl|wget|python/i

export async function POST(request: Request) {
  if (BOT.test(request.headers.get('user-agent') ?? '')) return new Response(null, { status: 204 })
  if (!rateLimit(`visit:${clientIp(request)}`, 30, 60_000)) return new Response(null, { status: 204 })
  let body: { pageId?: unknown; kind?: unknown; source?: unknown; content?: unknown }
  try {
    const text = await request.text()
    if (text.length > 2000) return new Response(null, { status: 413 })
    body = JSON.parse(text)
  } catch {
    return new Response(null, { status: 400 })
  }
  const kind = body.kind === 'person' || body.kind === 'visit_person' ? body.kind : 'visit'
  if (typeof body.pageId !== 'string') return new Response(null, { status: 400 })
  const source = typeof body.source === 'string' ? body.source.slice(0, 40) : ''
  const counted = await recordVisit(body.pageId, visitSource(source), kind)
  // Tappa 16: a visit from a post of the CRM (utm_content=<post>) is counted also on the post.
  const channel = channelFromUtm(source)
  if (counted && kind !== 'person' && channel && typeof body.content === 'string') await recordPostVisit(body.pageId, body.content.slice(0, 40), channel)
  return new Response(null, { status: 204 })
}
