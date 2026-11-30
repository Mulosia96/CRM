import type { SourceSpec } from '@/features/reports/catalog'
import type { FieldSpec } from '@/features/segments/types'

// The catalogues the AI may use, written as compact text (plan tappa 9, Tasks 7 and 8). Only what the role sees:
// the AI cannot even name a field that the CRM would refuse.

export function reportCatalogText(catalog: SourceSpec[]): string {
  return catalog
    .map(s => {
      const fields = s.fields
        .map(f => `  - ${f.key} (${f.type}${f.splitOnly ? ', solo per dividere' : ''}): ${f.label}${f.options ? ` [${Object.keys(f.options).join(', ')}]` : ''}`)
        .join('\n')
      const ready = s.ready.length ? `\n  misure pronte: ${s.ready.map(r => `${r.key} (${r.label})`).join(', ')}` : ''
      return `Fonte ${s.key}: ${s.label}. Conta: ${s.countLabel}. Persone del filtro: ${s.entity === 'contact' ? 'contact' : 'company'}.\n${fields}${ready}`
    })
    .join('\n\n')
}

export function filterCatalogText(fields: FieldSpec[]): string {
  return fields
    .map(f => `- ${f.field} (${f.type}): ${f.label}; operatori: ${f.ops.join(', ')}${f.options ? `; valori: ${f.options.join(', ')}` : ''}`)
    .join('\n')
}
