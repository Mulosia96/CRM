'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { CustomFieldsInputs, toFormValues } from '@/components/custom-fields/custom-fields-inputs'
import { createContact, updateContact } from '@/features/contacts/actions'
import type { CustomFieldDef, CustomValue } from '@/features/custom-fields/validate'
import type { DuplicateMatch } from '@/features/contacts/duplicates'
import type { ContactInput } from '@/features/contacts/schema'
import { personName } from '@/lib/format'
import { StageSelect } from '@/components/stages/stage-select'
import type { Stage } from '@/features/stages/stages'

export type ContactFormValues = {
  firstName: string
  lastName: string
  email: string
  phone: string
  birthDate: string
  street: string
  city: string
  zip: string
  province: string
  notes: string
  stage: Stage
}

export const EMPTY_CONTACT: ContactFormValues = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  birthDate: '',
  street: '',
  city: '',
  zip: '',
  province: '',
  notes: '',
  stage: 'lead',
}

function toInput(v: ContactFormValues, force: boolean): ContactInput {
  return {
    firstName: v.firstName,
    lastName: v.lastName,
    email: v.email,
    phone: v.phone,
    birthDate: v.birthDate,
    address: { street: v.street, city: v.city, zip: v.zip, province: v.province },
    notes: v.notes,
    stage: v.stage,
    force,
  }
}

type Props = {
  contactId?: string
  initial: ContactFormValues
  customDefs?: CustomFieldDef[]
  initialCustom?: Record<string, CustomValue>
  /** Extra fields (custom fields, consent) rendered inside the form. */
  children?: React.ReactNode
  /** Lets extra fields add their values to the input before saving. */
  extendInput?: (input: ContactInput) => ContactInput
  /** For roles that can only look: fields disabled, no save button. */
  readOnly?: boolean
}

export function ContactForm({ contactId, initial, customDefs = [], initialCustom = {}, children, extendInput, readOnly = false }: Props) {
  const router = useRouter()
  const [values, setValues] = useState(initial)
  const [custom, setCustom] = useState(() => toFormValues(customDefs, initialCustom))
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([])
  const [pending, startTransition] = useTransition()

  const field = (key: keyof ContactFormValues) => ({
    id: `contact-${key}`,
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setSaved(false)
      setValues({ ...values, [key]: e.target.value })
    },
  })

  function save(force: boolean) {
    setError(null)
    setSaved(false)
    startTransition(async () => {
      const base = { ...toInput(values, force), ...(customDefs.length > 0 ? { custom } : {}) }
      const input = extendInput ? extendInput(base) : base
      const result = contactId ? await updateContact(contactId, input) : await createContact(input)
      if (result.ok) {
        setDuplicates([])
        if (contactId) {
          setSaved(true)
          router.refresh()
        } else router.push(`/contatti/${result.data.id}`)
        return
      }
      if (result.code === 'conflict') setDuplicates(result.data as DuplicateMatch[])
      setError(result.error)
    })
  }

  return (
    <form
      className="space-y-4"
      onSubmit={e => {
        e.preventDefault()
        save(false)
      }}
    >
      <fieldset disabled={readOnly} className="min-w-0 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="contact-firstName">Nome</Label>
            <Input {...field('firstName')} autoComplete="off" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="contact-lastName">Cognome</Label>
            <Input {...field('lastName')} autoComplete="off" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="contact-email">Email</Label>
            <Input {...field('email')} type="email" autoComplete="off" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="contact-phone">Telefono</Label>
            <Input {...field('phone')} type="tel" autoComplete="off" />
          </div>
          <StageSelect
            id="contact-stage"
            value={values.stage}
            onChange={stage => {
              setSaved(false)
              setValues({ ...values, stage })
            }}
          />
          <div className="space-y-2">
            <Label htmlFor="contact-birthDate">Data di nascita</Label>
            <Input {...field('birthDate')} placeholder="gg/mm/aaaa" inputMode="numeric" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="contact-street">Indirizzo</Label>
            <Input {...field('street')} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="contact-city">Città</Label>
            <Input {...field('city')} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="contact-zip">CAP</Label>
              <Input {...field('zip')} inputMode="numeric" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contact-province">Provincia</Label>
              <Input {...field('province')} maxLength={2} />
            </div>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-notes">Note</Label>
          <Textarea {...field('notes')} rows={3} />
        </div>
        <CustomFieldsInputs defs={customDefs} values={custom} onChange={setCustom} />
        {children}

        {error && (
          <div role="alert" className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
            <p className="text-destructive">{error}</p>
            {duplicates.length > 0 && (
              <>
                <ul className="space-y-1">
                  {duplicates.map(d => (
                    <li key={d.id}>
                      <Link href={`/contatti/${d.id}`} className="underline">
                        Apri quello esistente: {personName(d) || 'senza nome'}
                      </Link>{' '}
                      <span className="text-muted-foreground">(stesso {d.matchedOn === 'email' ? 'indirizzo email' : 'telefono'})</span>
                    </li>
                  ))}
                </ul>
                <Button type="button" variant="outline" size="sm" onClick={() => save(true)} disabled={pending}>
                  {contactId ? 'Salva comunque' : 'Crea comunque'}
                </Button>
              </>
            )}
          </div>
        )}
        {saved && (
          <p role="status" className="text-sm text-muted-foreground">
            Salvato.
          </p>
        )}
      </fieldset>
      {!readOnly && (
        <Button type="submit" disabled={pending}>
          {pending ? 'Salvo…' : contactId ? 'Salva' : 'Crea contatto'}
        </Button>
      )}
    </form>
  )
}
