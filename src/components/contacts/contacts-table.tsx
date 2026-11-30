'use client'

import { STAGE_LABEL } from '@/features/stages/stages'
import { DataTable, type DataColumn } from '@/components/data-table/data-table'
import { TagBadge } from '@/components/tags/tag-badge'
import type { CustomFieldDef } from '@/features/custom-fields/validate'
import type { Tag } from '@/features/tags/service'
import type { ContactRow } from '@/features/contacts/service'
import { formatDate, formatPhone, personName, SOURCE_LABEL } from '@/lib/format'

export type ContactListRow = Omit<ContactRow, 'createdAt' | 'updatedAt'> & { createdAt: string }

const COLUMNS: DataColumn<ContactListRow>[] = [
  { key: 'name', label: 'Nome', value: r => personName(r) },
  { key: 'email', label: 'Email', value: r => r.email },
  { key: 'phone', label: 'Telefono', value: r => formatPhone(r.phone) },
  { key: 'city', label: 'Città', value: r => r.address.city },
  { key: 'stage', label: 'Fase', value: r => STAGE_LABEL[r.stage] },
  { key: 'birthDate', label: 'Data di nascita', defaultVisible: false, value: r => formatDate(r.birthDate) },
  { key: 'source', label: 'Origine', defaultVisible: false, value: r => SOURCE_LABEL[r.source] ?? r.source },
  { key: 'createdAt', label: 'Creato il', value: r => formatDate(r.createdAt) },
]

type Props = {
  rows: ContactListRow[]
  customDefs?: CustomFieldDef[]
  tagsById?: Record<string, Tag[]>
  extraColumns?: DataColumn<ContactListRow>[]
  onSelectionChange?: (ids: string[]) => void
  selectionResetKey?: string | number
}

export function ContactsTable({ rows, customDefs = [], tagsById = {}, extraColumns = [], onSelectionChange, selectionResetKey }: Props) {
  const tagColumn: DataColumn<ContactListRow> = {
    key: 'tags',
    label: 'Etichette',
    value: r => (
      <span className="flex flex-wrap gap-1">
        {(tagsById[r.id] ?? []).map(t => (
          <TagBadge key={t.id} name={t.name} color={t.color} />
        ))}
      </span>
    ),
  }
  const customColumns: DataColumn<ContactListRow>[] = customDefs.map(d => ({
    key: `custom.${d.key}`,
    label: d.label,
    defaultVisible: false,
    value: r => {
      const v = r.custom[d.key]
      if (v === null || v === undefined) return ''
      if (typeof v === 'boolean') return v ? 'Sì' : 'No'
      return d.type === 'date' ? formatDate(String(v)) : String(v)
    },
  }))
  return (
    <DataTable
      storageKey="contacts"
      columns={[...COLUMNS, tagColumn, ...customColumns, ...extraColumns]}
      rows={rows}
      rowHref={r => `/contatti/${r.id}`}
      emptyText="Nessun contatto da mostrare."
      emptyHint="Cambia la ricerca o i filtri, oppure importa i tuoi clienti o aggiungine uno con Nuovo."
      selectable={!!onSelectionChange}
      onSelectionChange={onSelectionChange}
      selectionResetKey={selectionResetKey}
    />
  )
}
