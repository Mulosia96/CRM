/** Values of the automatic fields for one person (design 2026-11-02 §5.1). */
export type MergeData = { nome?: string; punti?: number; livello?: string; premio?: string; attivita: string; sito?: string }

export const MERGE_FIELDS = ['nome', 'punti', 'livello', 'premio', 'attivita', 'sito'] as const
export type MergeField = (typeof MERGE_FIELDS)[number]

const FIELD = /( ?)\{\{(\w+)(?:\|([^}]*))?\}\}/g

/**
 * Fills {{nome}}, {{punti}}… with the person's values. `{{nome|cliente}}` uses "cliente" when the value is missing;
 * without a fallback a missing value also takes away the space before it ("Ciao {{nome}}," → "Ciao,").
 * `escape` is applied to the values (not to the text around them), for fields inside HTML.
 */
export function applyMerge(text: string, data: MergeData, escape: (v: string) => string = v => v): string {
  return text.replace(FIELD, (match, space: string, field: string, fallback: string | undefined) => {
    if (!(MERGE_FIELDS as readonly string[]).includes(field)) return match
    const raw = data[field as MergeField]
    const value = raw === undefined || raw === null || raw === '' ? null : String(raw)
    if (value !== null) return space + escape(value)
    if (fallback !== undefined && fallback.trim() !== '') return space + escape(fallback.trim())
    return ''
  })
}
