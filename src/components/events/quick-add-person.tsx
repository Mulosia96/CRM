'use client'

import { UserPlus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { quickAddPerson } from '@/features/events/actions'

/** "Aggiungi persona" at the stand: three large fields and one button, on the phone too. */
export function QuickAddPerson({ eventId }: { eventId: string }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [message, setMessage] = useState<{ error: string } | { added: string } | null>(null)
  const [pending, startTransition] = useTransition()

  return (
    <form
      aria-label="Aggiungi persona"
      className="grid gap-3"
      onSubmit={e => {
        e.preventDefault()
        startTransition(async () => {
          const r = await quickAddPerson(eventId, { name, phone, email, consentEmail: consent })
          if (!r.ok) return setMessage({ error: r.error })
          setMessage({ added: r.data.created ? `${name} è tra gli iscritti.` : `${name} era già nei contatti: ora è tra gli iscritti.` })
          setName('')
          setPhone('')
          setEmail('')
          setConsent(false)
          router.refresh()
        })
      }}
    >
      <div className="grid gap-1">
        <Label htmlFor="quick-name">Nome e cognome</Label>
        <Input id="quick-name" value={name} onChange={e => setName(e.target.value)} autoComplete="off" required className="h-11 text-base" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1">
          <Label htmlFor="quick-phone">Telefono</Label>
          <Input id="quick-phone" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} autoComplete="off" className="h-11 text-base" />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="quick-email">Email</Label>
          <Input id="quick-email" type="email" inputMode="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="off" className="h-11 text-base" />
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-0.5 size-4" />
        Ha dato il consenso a ricevere email promozionali
      </label>
      <Button type="submit" size="lg" disabled={pending} className="h-11">
        <UserPlus aria-hidden />
        Aggiungi persona
      </Button>
      {message && (
        <p role={'error' in message ? 'alert' : 'status'} className={'error' in message ? 'text-sm text-destructive' : 'text-sm'}>
          {'error' in message ? message.error : message.added}
        </p>
      )}
    </form>
  )
}
