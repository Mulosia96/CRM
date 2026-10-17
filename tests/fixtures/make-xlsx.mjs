// Generates tests/fixtures/contatti.xlsx (run once: node tests/fixtures/make-xlsx.mjs)
import ExcelJS from 'exceljs'

const wb = new ExcelJS.Workbook()
const ws = wb.addWorksheet('Clienti')
ws.addRow(['Nome', 'Cognome', 'Email', 'Telefono', 'Compleanno'])
ws.addRow(['Anna', 'Gialli', 'anna@example.it', 3471112222, new Date(Date.UTC(1992, 6, 14))])
ws.addRow(['Paolo', 'Blu', 'paolo@example.it', '348 333 4444', new Date(Date.UTC(1980, 0, 2))])
await wb.xlsx.writeFile('tests/fixtures/contatti.xlsx')
console.log('ok')
