/** Escapes %, _ and backslash so user text is matched literally inside LIKE/ILIKE patterns. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, ch => '\\' + ch)
}
