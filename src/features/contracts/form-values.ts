import 'server-only'
import type { Tx } from '@/db/client'
import type { ContractFormValues } from '@/components/contracts/contract-form'
import { getCompany } from '@/features/companies/service'
import { getContact } from '@/features/contacts/service'
import { personName } from '@/lib/format'

/** The person and the company of a contract as the pickers of the form show them. */
export async function pickedCustomer(tx: Tx, accountId: string, contactId: string | null, companyId: string | null) {
  const contact = contactId ? await getContact(tx, accountId, contactId) : null
  const company = companyId ? await getCompany(tx, accountId, companyId) : null
  return {
    contact: contact ? { id: contact.id, label: personName(contact) || contact.email || 'Persona' } : null,
    company: company ? { id: company.id, label: company.name } : null,
  } satisfies Pick<ContractFormValues, 'contact' | 'company'>
}
