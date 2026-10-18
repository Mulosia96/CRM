import ExcelJS from 'exceljs'
import Papa from 'papaparse'
import { decodeText, detectDelimiter } from './decode'

export const MAX_ROWS = 25_000
export const MAX_BYTES = 10 * 1024 * 1024

export class ImportFileError extends Error {}

export type ParsedFile = { headers: string[]; rows: string[][] }

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'object') {
    if ('result' in value) return cellText(value.result as ExcelJS.CellValue)
    if ('text' in value && typeof value.text === 'string') return value.text
    if ('richText' in value) return value.richText.map(r => r.text).join('')
    return ''
  }
  return String(value).trim()
}

function finish(table: string[][]): ParsedFile {
  const [headerRow, ...body] = table
  if (!headerRow || headerRow.every(h => !h.trim())) throw new ImportFileError('Il file è vuoto o manca la riga con i nomi delle colonne.')
  const headers = headerRow.map((h, i) => h.trim() || `Colonna ${i + 1}`)
  const rows = body
    .map(r => headers.map((_, i) => (r[i] ?? '').trim()))
    .filter(r => r.some(cell => cell !== ''))
  if (rows.length > MAX_ROWS) throw new ImportFileError('Il file ha più di 25.000 righe: dividilo in più file.')
  return { headers, rows }
}

/** Reads a CSV or .xlsx (first sheet). Dates from Excel become aaaa-mm-gg. */
export async function parseFile(name: string, bytes: Uint8Array): Promise<ParsedFile> {
  if (bytes.byteLength > MAX_BYTES) throw new ImportFileError('Il file è più grande di 10 MB.')
  const lower = name.toLowerCase()
  if (lower.endsWith('.xlsx')) {
    const wb = new ExcelJS.Workbook()
    try {
      await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
    } catch {
      throw new ImportFileError('Non riesco a leggere questo file Excel. Prova a salvarlo di nuovo come .xlsx o come CSV.')
    }
    const sheet = wb.worksheets[0]
    if (!sheet) throw new ImportFileError('Il file Excel non ha fogli.')
    const table: string[][] = []
    sheet.eachRow({ includeEmpty: false }, row => {
      const cells: string[] = []
      for (let c = 1; c <= sheet.columnCount; c++) cells.push(cellText(row.getCell(c).value))
      table.push(cells)
    })
    return finish(table)
  }
  if (lower.endsWith('.xls')) throw new ImportFileError('I file .xls (Excel vecchio) non sono supportati: salvalo come .xlsx o CSV.')
  const text = decodeText(bytes)
  const result = Papa.parse<string[]>(text, { delimiter: detectDelimiter(text), skipEmptyLines: 'greedy' })
  return finish(result.data)
}
