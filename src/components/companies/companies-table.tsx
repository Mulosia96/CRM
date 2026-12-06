'use client'

import { STAGE_LABEL } from '@/features/stages/stages'
import { DataTable, type DataColumn } from '@/components/data-table/data-table'
import { TagBadge } from '@/components/tags/tag-badge'
import type { CustomFieldDef } from '@/features/custom-fields/validate'
import type { Tag } from '@/features/tags/service'
import type { CompanyRow } from '@/features/companies/service'
import { formatDate, formatPhone } from '@/lib/format'
import { formatEuro } from '@/lib/money'
import { formatVat } from '@/lib/vat'
import { Badge } from '@/components/ui/badge'

export type CompanyListRow = Omit<CompanyRow, 'createdAt' | 'updatedAt'> & { createdAt: string }

const COLUMNS: DataColumn<CompanyListRow>[] = [
  { key: 'name', label: 'Ragione sociale', value: r => r.name },
  {
    key: 'vatNumber',
    label: 'Partita IVA',
    value: r =>
      r.vatNumber ? (
        formatVat(r.vatNumber, r.vatCountry)
      ) : (
        <Badge variant="outline" className="border-warning text-warning">
          Manca
        </Badge>
      ),
  },
  { key: 'email', label: 'Email', value: r => r.email },
  { key: 'phone', label: 'Telefono', value: r => formatPhone(r.phone) },
  { key: 'city', label: 'Città', value: r => r.address.city },
  { key: 'stage', label: 'Fase', value: r => STAGE_LABEL[r.stage] },
  { key: 'industry', label: 'Settore', defaultVisible: false, value: r => r.industry },
  {
    key: 'annualRevenue',
    label: 'Fatturato annuo',
    defaultVisible: false,
    value: r => (r.annualRevenueCents === null ? null : formatEuro(r.annualRevenueCents)),
  },
  { key: 'createdAt', label: 'Creata il', value: r => formatDate(r.createdAt) },
]

type Props = {
  rows: CompanyListRow[]
  customDefs?: CustomFieldDef[]
  tagsById?: Record<string, Tag[]>
  extraColumns?: DataColumn<CompanyListRow>[]
  onSelectionChange?: (ids: string[]) => void
  selectionResetKey?: string | number
}

export function CompaniesTable({ rows, customDefs = [], tagsById = {}, extraColumns = [], onSelectionChange, selectionResetKey }: Props) {
  const tagColumn: DataColumn<CompanyListRow> = {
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
  const customColumns: DataColumn<CompanyListRow>[] = customDefs.map(d => ({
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
      storageKey="companies"
      columns={[...COLUMNS, tagColumn, ...customColumns, ...extraColumns]}
      rows={rows}
      rowHref={r => `/aziende/${r.id}`}
      emptyText="Nessuna azienda da mostrare."
      emptyHint="Cambia la ricerca o i filtri, oppure importa le aziende o aggiungine una con Nuovo."
      selectable={!!onSelectionChange}
      onSelectionChange={onSelectionChange}
      selectionResetKey={selectionResetKey}
    />
  )
}
