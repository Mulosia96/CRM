'use client'

import { DataTable, type DataColumn } from '@/components/data-table/data-table'
import type { ContactRow } from '@/features/contacts/service'
import { formatDate, formatPhone, personName, SOURCE_LABEL } from '@/lib/format'

export type ContactListRow = Omit<ContactRow, 'createdAt' | 'updatedAt'> & { createdAt: string }

const COLUMNS: DataColumn<ContactListRow>[] = [
  { key: 'name', label: 'Nome', value: r => personName(r) },
  { key: 'email', label: 'Email', value: r => r.email },
  { key: 'phone', label: 'Telefono', value: r => formatPhone(r.phone) },
  { key: 'city', label: 'Città', value: r => r.address.city },
  { key: 'birthDate', label: 'Data di nascita', defaultVisible: false, value: r => formatDate(r.birthDate) },
  { key: 'source', label: 'Origine', defaultVisible: false, value: r => SOURCE_LABEL[r.source] ?? r.source },
  { key: 'createdAt', label: 'Creato il', value: r => formatDate(r.createdAt) },
]

type Props = {
  rows: ContactListRow[]
  extraColumns?: DataColumn<ContactListRow>[]
  onSelectionChange?: (ids: string[]) => void
  selectionResetKey?: string | number
}

export function ContactsTable({ rows, extraColumns = [], onSelectionChange, selectionResetKey }: Props) {
  return (
    <DataTable
      storageKey="contacts"
      columns={[...COLUMNS, ...extraColumns]}
      rows={rows}
      rowHref={r => `/contatti/${r.id}`}
      emptyText="Nessun contatto da mostrare."
      selectable={!!onSelectionChange}
      onSelectionChange={onSelectionChange}
      selectionResetKey={selectionResetKey}
    />
  )
}
