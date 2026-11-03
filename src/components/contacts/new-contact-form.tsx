'use client'

import { useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import type { CustomFieldDef } from '@/features/custom-fields/validate'
import { ContactForm, EMPTY_CONTACT } from './contact-form'

/** New contact form with the optional consent to promotional emails (design §5.17). */
export function NewContactForm({ customDefs }: { customDefs: CustomFieldDef[] }) {
  const [consent, setConsent] = useState(false)
  const [source, setSource] = useState('Raccolto di persona')
  return (
    <ContactForm initial={EMPTY_CONTACT} customDefs={customDefs} extendInput={input => (consent ? { ...input, consentEmail: { source } } : input)}>
      <div className="space-y-2 rounded-lg border p-3">
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={consent} onCheckedChange={v => setConsent(v)} className="mt-0.5" aria-label="Ha dato il consenso a ricevere email promozionali" />
          Ha dato il consenso a ricevere email promozionali
        </label>
        {consent && <Input aria-label="Come è stato raccolto il consenso" className="h-8" value={source} onChange={e => setSource(e.target.value)} />}
        <p className="text-xs text-muted-foreground">Senza consenso la persona non riceverà email promozionali.</p>
      </div>
    </ContactForm>
  )
}
