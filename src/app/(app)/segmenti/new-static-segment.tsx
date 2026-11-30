'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { saveSegment } from '@/features/segments/actions'

/** A static segment: name and type; then the page of the segment, where people are added. */
export function NewStaticSegment() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [objectType, setObjectType] = useState<'contact' | 'company'>('contact')
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <form
      className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4"
      onSubmit={e => {
        e.preventDefault()
        startTransition(async () => {
          const r = await saveSegment({ name, objectType, kind: 'static', entityIds: [] })
          if (!r.ok) return setMessage(r.error)
          router.push(`/segmenti/${r.data.id}`)
        })
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="static-name">Nuovo segmento fisso</Label>
        <Input id="static-name" value={name} onChange={e => setName(e.target.value)} placeholder="es. Invitati alla cena" required />
      </div>
      <select
        aria-label="Per"
        className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
        value={objectType}
        onChange={e => setObjectType(e.target.value as 'contact' | 'company')}
      >
        <option value="contact">Persone</option>
        <option value="company">Aziende</option>
      </select>
      <Button type="submit" disabled={pending}>
        Crea
      </Button>
      {message && (
        <p role="status" className="w-full text-sm">
          {message}
        </p>
      )}
    </form>
  )
}
