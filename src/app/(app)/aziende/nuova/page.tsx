import { CompanyForm, EMPTY_COMPANY } from '@/components/companies/company-form'

export const metadata = { title: 'Nuova azienda' }

export default function NewCompanyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Nuova azienda</h1>
      <CompanyForm initial={EMPTY_COMPANY} />
    </div>
  )
}
