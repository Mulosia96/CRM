import ExcelJS from 'exceljs'

export type Cell = string | number | Date | null
/** How the numbers of a column are shown in Excel: euro, percent (0–100), whole numbers. */
export type ColumnFormat = 'euro' | 'percent' | 'count' | 'number' | null
export type Sheet = { name: string; headers: string[]; rows: Cell[][]; formats?: ColumnFormat[]; boldLastRow?: boolean }

const NUM_FMT: Record<Exclude<ColumnFormat, null>, string> = {
  euro: '#,##0.00 "€"',
  percent: '0.0"%"',
  count: '#,##0',
  number: '#,##0.##',
}

/** A sheet name Excel accepts: at most 31 characters, none of []:*?/\, unique in the file. */
function sheetName(raw: string, used: Set<string>): string {
  const base = raw.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Foglio'
  let name = base
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base.slice(0, 31 - String(i).length - 1)} ${i}`
  used.add(name.toLowerCase())
  return name
}

/** Excel file with one sheet per entry; every text is written as text, never as a formula. */
export async function toXlsxSheets(sheets: Sheet[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook()
  const used = new Set<string>()
  for (const s of sheets) {
    const ws = wb.addWorksheet(sheetName(s.name, used))
    ws.addRow(s.headers).font = { bold: true }
    for (const r of s.rows) ws.addRow(r.map(v => (v === null ? '' : v)))
    if (s.boldLastRow && s.rows.length) ws.lastRow!.font = { bold: true }
    ws.columns.forEach((c, i) => {
      c.width = 18
      const f = s.formats?.[i]
      if (f) c.numFmt = NUM_FMT[f]
    })
  }
  const buffer = await wb.xlsx.writeBuffer()
  return new Uint8Array(buffer as ArrayBuffer)
}

/** Excel file with one sheet. */
export function toXlsx(headers: string[], rows: Cell[][], sheetName = 'Dati'): Promise<Uint8Array> {
  return toXlsxSheets([{ name: sheetName, headers, rows }])
}
