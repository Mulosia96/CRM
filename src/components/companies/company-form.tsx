'use client'

import Link from 'next/link'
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
import { VAT_COUNTRIES } from '@/lib/vat'
import { StageSelect } from '@/components/stages/stage-select'
import type { Stage } from '@/features/stages/stages'

const selectClass = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm'

export type CompanyFormValues = {
  name: string
  vatNumber: string
  vatCountry: string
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
  stage: Stage
}

export const EMPTY_COMPANY: CompanyFormValues = {
  name: '',
  vatNumber: '',
  vatCountry: 'IT',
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
  stage: 'lead',
}

const LABELS: Record<keyof CompanyFormValues, string> = {
  name: 'Ragione sociale',
  vatNumber: 'Partita IVA',
  vatCountry: 'Paese della partita IVA',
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
  stage: 'Fase',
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
  const [sameId, setSameId] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, startTransition] = useTransition()

  function save() {
    setError(null)
    setSameId(null)
    setSaved(false)
    startTransition(async () => {
      const base: CompanyInput = {
        name: values.name,
        vatNumber: values.vatNumber,
        vatCountry: values.vatCountry,
        taxCode: values.taxCode,
        email: values.email,
        phone: values.phone,
        website: values.website,
        industry: values.industry,
        annualRevenue: values.annualRevenue,
        address: { street: values.street, city: values.city, zip: values.zip, province: values.province },
        notes: values.notes,
        stage: values.stage,
        ...(customDefs.length > 0 ? { custom } : {}),
      }
      const input = extendInput ? extendInput(base) : base
      const result = companyId ? await updateCompany(companyId, input) : await createCompany(input)
      if (!result.ok) {
        const other = result.code === 'conflict' && result.data && typeof result.data === 'object' && 'id' in result.data ? String(result.data.id) : null
        setSameId(other)
        return setError(result.error)
      }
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
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2">
            <div className="space-y-2">
              <Label htmlFor="company-vatCountry">Paese</Label>
              <select
                id="company-vatCountry"
                className={selectClass}
                value={values.vatCountry}
                onChange={e => setValues({ ...values, vatCountry: e.target.value })}
              >
                {VAT_COUNTRIES.map(c => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            {text('vatNumber', { required: true, inputMode: values.vatCountry === 'IT' ? 'numeric' : undefined, 'aria-describedby': 'company-vat-help' })}
          </div>
          <p id="company-vat-help" className="-mt-2 text-xs text-muted-foreground sm:col-span-2">
            La partita IVA serve per ogni azienda. Per un’azienda estera scegli il Paese.
          </p>
          {text('taxCode')}
          <StageSelect id="company-stage" value={values.stage} onChange={stage => setValues({ ...values, stage })} />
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
            {sameId && (
              <>
                {' '}
                <Link href={`/aziende/${sameId}`} className="underline">
                  Apri l’azienda
                </Link>
              </>
            )}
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
