'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { CustomFieldsInputs, toFormValues } from '@/components/custom-fields/custom-fields-inputs'
import { createCompany, updateCompany } from '@/features/companies/actions'
import type { CustomFieldDef, CustomValue } from '@/features/custom-fields/validate'
import type { CompanyInput } from '@/features/companies/schema'

export type CompanyFormValues = {
  name: string
  vatNumber: string
  taxCode: string
  email: string
  phone: string
  website: string
  industry: string
  annualRevenue: string
  street: string
  city: string
  zip: string
  province: string
  notes: string
}

export const EMPTY_COMPANY: CompanyFormValues = {
  name: '',
  vatNumber: '',
  taxCode: '',
  email: '',
  phone: '',
  website: '',
  industry: '',
  annualRevenue: '',
  street: '',
  city: '',
  zip: '',
  province: '',
  notes: '',
}

const LABELS: Record<keyof CompanyFormValues, string> = {
  name: 'Ragione sociale',
  vatNumber: 'Partita IVA',
  taxCode: 'Codice fiscale',
  email: 'Email',
  phone: 'Telefono',
  website: 'Sito web',
  industry: 'Settore',
  annualRevenue: 'Fatturato annuo (€)',
  street: 'Indirizzo',
  city: 'Città',
  zip: 'CAP',
  province: 'Provincia',
  notes: 'Note',
}

type Props = {
  companyId?: string
  initial: CompanyFormValues
  customDefs?: CustomFieldDef[]
  initialCustom?: Record<string, CustomValue>
  children?: React.ReactNode
  extendInput?: (input: CompanyInput) => CompanyInput
  /** For roles that can only look: fields disabled, no save button. */
  readOnly?: boolean
}

export function CompanyForm({ companyId, initial, customDefs = [], initialCustom = {}, children, extendInput, readOnly = false }: Props) {
  const router = useRouter()
  const [values, setValues] = useState(initial)
  const [custom, setCustom] = useState(() => toFormValues(customDefs, initialCustom))
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, startTransition] = useTransition()

  function save() {
    setError(null)
    setSaved(false)
    startTransition(async () => {
      const base: CompanyInput = {
        name: values.name,
        vatNumber: values.vatNumber,
        taxCode: values.taxCode,
        email: values.email,
        phone: values.phone,
        website: values.website,
        industry: values.industry,
        annualRevenue: values.annualRevenue,
        address: { street: values.street, city: values.city, zip: values.zip, province: values.province },
        notes: values.notes,
        ...(customDefs.length > 0 ? { custom } : {}),
      }
      const input = extendInput ? extendInput(base) : base
      const result = companyId ? await updateCompany(companyId, input) : await createCompany(input)
      if (!result.ok) return setError(result.error)
      if (companyId) {
        setSaved(true)
        router.refresh()
      } else router.push(`/aziende/${result.data.id}`)
    })
  }

  const text = (key: keyof CompanyFormValues, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="space-y-2">
      <Label htmlFor={`company-${key}`}>{LABELS[key]}</Label>
      <Input
        id={`company-${key}`}
        value={values[key]}
        onChange={e => {
          setSaved(false)
          setValues({ ...values, [key]: e.target.value })
        }}
        {...props}
      />
    </div>
  )

  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault()
        save()
      }}
    >
      <fieldset disabled={readOnly} className="min-w-0 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {text('name', { required: true })}
          {text('vatNumber')}
          {text('taxCode')}
          {text('industry')}
          {text('annualRevenue', { inputMode: 'decimal', placeholder: 'es. 120.000' })}
          {text('email', { type: 'email' })}
          {text('phone', { type: 'tel' })}
          {text('website')}
          {text('street')}
          {text('city')}
          <div className="grid grid-cols-2 gap-4">
            {text('zip', { inputMode: 'numeric' })}
            {text('province', { maxLength: 2 })}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="company-notes">{LABELS.notes}</Label>
          <Textarea id="company-notes" rows={3} value={values.notes} onChange={e => setValues({ ...values, notes: e.target.value })} />
        </div>
        <CustomFieldsInputs defs={customDefs} values={custom} onChange={setCustom} />
        {children}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {saved && (
          <p role="status" className="text-sm text-muted-foreground">
            Salvato.
          </p>
        )}
      </fieldset>
      {!readOnly && (
        <Button type="submit" disabled={pending}>
          {pending ? 'Salvo…' : companyId ? 'Salva' : 'Crea azienda'}
        </Button>
      )}
    </form>
  )
}
