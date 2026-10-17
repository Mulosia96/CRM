import ExcelJS from 'exceljs'

/** Excel file with one sheet; every text is written as text, never as a formula. */
export async function toXlsx(headers: string[], rows: (string | number | Date | null)[][], sheetName = 'Dati'): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(sheetName)
  ws.addRow(headers).font = { bold: true }
  for (const r of rows) ws.addRow(r.map(v => (v === null ? '' : v)))
  ws.columns.forEach(c => {
    c.width = 18
  })
  const buffer = await wb.xlsx.writeBuffer()
  return new Uint8Array(buffer as ArrayBuffer)
}
