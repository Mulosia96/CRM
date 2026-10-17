'use client'

import { DataTable, type DataColumn } from '@/components/data-table/data-table'
import type { CompanyRow } from '@/features/companies/service'
import { formatDate, formatPhone } from '@/lib/format'

export type CompanyListRow = Omit<CompanyRow, 'createdAt' | 'updatedAt'> & { createdAt: string }

const COLUMNS: DataColumn<CompanyListRow>[] = [
  { key: 'name', label: 'Ragione sociale', value: r => r.name },
  { key: 'vatNumber', label: 'Partita IVA', value: r => r.vatNumber },
  { key: 'email', label: 'Email', value: r => r.email },
  { key: 'phone', label: 'Telefono', value: r => formatPhone(r.phone) },
  { key: 'city', label: 'Città', value: r => r.address.city },
  { key: 'industry', label: 'Settore', defaultVisible: false, value: r => r.industry },
  { key: 'createdAt', label: 'Creata il', value: r => formatDate(r.createdAt) },
]

type Props = {
  rows: CompanyListRow[]
  extraColumns?: DataColumn<CompanyListRow>[]
  onSelectionChange?: (ids: string[]) => void
  selectionResetKey?: string | number
}

export function CompaniesTable({ rows, extraColumns = [], onSelectionChange, selectionResetKey }: Props) {
  return (
    <DataTable
      storageKey="companies"
      columns={[...COLUMNS, ...extraColumns]}
      rows={rows}
      rowHref={r => `/aziende/${r.id}`}
      emptyText="Nessuna azienda da mostrare."
      selectable={!!onSelectionChange}
      onSelectionChange={onSelectionChange}
      selectionResetKey={selectionResetKey}
    />
  )
}
