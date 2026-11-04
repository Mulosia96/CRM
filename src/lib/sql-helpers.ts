/** Escapes %, _ and backslash so user text is matched literally inside LIKE/ILIKE patterns. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, ch => '\\' + ch)
}

/** A unique index refused the row (Postgres 23505), directly or wrapped by drizzle. */
export function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } }
  return err?.code === '23505' || err?.cause?.code === '23505'
}
