'use client'

import { useState } from 'react'
import { CompaniesTable, type CompanyListRow } from '@/components/companies/companies-table'
import { ContactsTable, type ContactListRow } from '@/components/contacts/contacts-table'
import type { CustomFieldDef } from '@/features/custom-fields/validate'
import type { Tag } from '@/features/tags/service'
import { BulkBar } from './bulk-bar'
import { UndoNotice, type Notice } from './undo-notice'

type Common = {
  customDefs: CustomFieldDef[]
  tagsById: Record<string, Tag[]>
  allTags: Tag[]
  staticSegments: { id: string; name: string }[]
  isOwner: boolean
  mailingLists?: { id: string; name: string }[]
  ai?: boolean
  /** Automations switched on that start by hand (contacts, only for who can switch them on). */
  manualAutomations?: { id: string; name: string }[]
}

/** List with row selection, the bulk actions bar and the undo notice. */
export function SelectableList(props: Common & ({ entityType: 'contact'; rows: ContactListRow[] } | { entityType: 'company'; rows: CompanyListRow[] })) {
  const [selected, setSelected] = useState<string[]>([])
  const [notice, setNotice] = useState<Notice | null>(null)
  const [resetKey, setResetKey] = useState(0)

  const onDone = (n: Notice) => {
    setNotice(n)
    setSelected([])
    setResetKey(k => k + 1)
  }

  return (
    <div className="space-y-2">
      <BulkBar
        entityType={props.entityType}
        selected={selected}
        tags={props.allTags}
        customDefs={props.customDefs}
        staticSegments={props.staticSegments}
        isOwner={props.isOwner}
        mailingLists={props.mailingLists}
        onDone={onDone}
        ai={props.ai}
        manualAutomations={props.manualAutomations}
      />
      {props.entityType === 'contact' ? (
        <ContactsTable rows={props.rows} customDefs={props.customDefs} tagsById={props.tagsById} onSelectionChange={setSelected} selectionResetKey={resetKey} />
      ) : (
        <CompaniesTable rows={props.rows} customDefs={props.customDefs} tagsById={props.tagsById} onSelectionChange={setSelected} selectionResetKey={resetKey} />
      )}
      <UndoNotice notice={notice} onClose={() => setNotice(null)} />
    </div>
  )
}
