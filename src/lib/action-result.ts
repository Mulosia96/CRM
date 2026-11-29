/** limit_reached: the plan does not allow more (users, contacts, emails of the month). */
export type ActionErrorCode = 'forbidden' | 'not_found' | 'invalid' | 'conflict' | 'limit_reached'

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: ActionErrorCode; data?: unknown }

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data }
}

export function fail(error: string, code?: ActionErrorCode, data?: unknown): ActionResult<never> {
  const result: { ok: false; error: string; code?: ActionErrorCode; data?: unknown } = { ok: false, error }
  if (code !== undefined) result.code = code
  if (data !== undefined) result.data = data
  return result
}
