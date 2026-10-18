/** A number or phone: optional sign at the start, then only digits, spaces, dots and brackets. */
const NUMBER_OR_PHONE = /^[+-]?[\d\s().]+$/

/**
 * Stops spreadsheet programs from running a cell as a formula (CSV injection):
 * cells starting with = @ tab or CR get a leading apostrophe, and so do cells
 * starting with + or - unless they are a plain number or phone ("+39 345…", "-12.5").
 */
export function escapeCsvCell(value: string): string {
  if (value === '') return value
  const first = value[0]
  if (first === '=' || first === '@' || first === '\t' || first === '\r') return `'${value}`
  if ((first === '+' || first === '-') && !NUMBER_OR_PHONE.test(value)) return `'${value}`
  return value
}

function quote(cell: string): string {
  return /[;"\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell
}

/** CSV the way Italian Excel opens it: ";" separator, UTF-8 with BOM, CRLF line ends. */
export function toCsv(headers: string[], rows: string[][]): string {
  const line = (cells: string[]) => cells.map(c => quote(escapeCsvCell(c ?? ''))).join(';')
  return '﻿' + [line(headers), ...rows.map(line)].join('\r\n') + '\r\n'
}
