'use client'

import { Mail } from 'lucide-react'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { sendSingleEmail } from '@/features/email/actions'
import { TextDraftHelper } from '@/components/ai/text-draft-helper'

/** "Scrivi un'email": a one-to-one message to the contact, in the style of the business. */
export function WriteEmailDialog({ contactId, email, ai = false }: { contactId: string; email: string; ai?: boolean }) {
  const [open, setOpen] = useState(false)
  const [subject, setSubject] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [pending, startTransition] = useTransition()

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (next) {
      setSubject('')
      setText('')
      setError(null)
      setDone(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <Mail aria-hidden />
        Scrivi un’email
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Scrivi un’email</DialogTitle>
          <DialogDescription>A {email}. Parte con il logo e i colori della tua attività; le risposte arrivano al tuo indirizzo.</DialogDescription>
        </DialogHeader>
        {done ? (
          <p role="status" className="text-sm">
            Email in partenza.
          </p>
        ) : (
          <form
            id="write-email"
            className="space-y-3"
            onSubmit={e => {
              e.preventDefault()
              startTransition(async () => {
                const r = await sendSingleEmail(contactId, { subject, text })
                if (!r.ok) return setError(r.error)
                setError(null)
                setDone(true)
              })
            }}
          >
            {ai && (
              <TextDraftHelper
                target={{ kind: 'reply', contactId }}
                onDraft={d => {
                  setSubject(d.subject)
                  setText(d.text)
                }}
              />
            )}
            <div className="grid gap-1">
              <Label htmlFor="single-subject">Oggetto</Label>
              <Input id="single-subject" value={subject} onChange={e => setSubject(e.target.value)} maxLength={200} required />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="single-text">Messaggio</Label>
              <Textarea id="single-text" value={text} onChange={e => setText(e.target.value)} rows={8} required />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </form>
        )}
        <DialogFooter>
          {done ? (
            <Button onClick={() => setOpen(false)}>Chiudi</Button>
          ) : (
            <Button type="submit" form="write-email" disabled={pending}>
              Invia
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
