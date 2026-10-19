// Sliding-window rate limit kept in memory: enough for one server. Each key keeps the
// timestamps of its recent requests; keys with nothing recent are dropped now and then.

const hits = new Map<string, number[]>()
let calls = 0

function sweep(now: number, windowMs: number) {
  for (const [key, times] of hits) if (times[times.length - 1] <= now - windowMs) hits.delete(key)
}

/** true = the request may go ahead; false = too many in the last windowMs. */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  if (++calls % 1000 === 0) sweep(now, windowMs)
  const recent = (hits.get(key) ?? []).filter(t => t > now - windowMs)
  if (recent.length >= limit) {
    hits.set(key, recent)
    return false
  }
  recent.push(now)
  hits.set(key, recent)
  return true
}
