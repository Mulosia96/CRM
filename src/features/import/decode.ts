/** Text of an uploaded file: UTF-8 when valid (BOM removed), otherwise Windows-1252, the default of Excel in Italy. */
export function decodeText(bytes: Uint8Array): string {
  let start = 0
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3
  const body = bytes.subarray(start)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(body)
  } catch {
    return new TextDecoder('windows-1252').decode(body)
  }
}

/** Separator used in the first lines: Italian Excel saves CSV with ";". */
export function detectDelimiter(sample: string): ';' | ',' | '\t' {
  const lines = sample.split(/\r?\n/).filter(Boolean).slice(0, 5)
  const score = (d: string) => lines.reduce((n, l) => n + l.split(d).length - 1, 0)
  const candidates: (';' | ',' | '\t')[] = [';', ',', '\t']
  return candidates.reduce((best, d) => (score(d) > score(best) ? d : best), ';')
}
