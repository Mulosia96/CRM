import { LegalDocument } from '@/components/legal/legal-document'
import { LEGAL_PAGES } from '@/features/legal/documents'

export const metadata = { title: LEGAL_PAGES.dpa.title }

export default function Page() {
  return <LegalDocument page="dpa" />
}
