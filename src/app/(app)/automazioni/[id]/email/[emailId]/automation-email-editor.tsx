'use client'

import { EmailDraftButton } from '@/components/ai/email-draft-dialog'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Save, Send, Trash2 } from 'lucide-react'
import { EmailEditor } from '@/components/email-editor/email-editor'
import type { LinkablePage } from '@/components/email-editor/block-panel'
import { previewable } from '@/components/email-editor/block-meta'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { deleteAutomationEmail, saveAutomationEmail } from '@/features/automations/actions'
import { sendTestEmail } from '@/features/campaigns/actions'
import type { EmailContent } from '@/features/email/blocks'

/** The email of a step: name, subject and blocks, saved by hand; a test email to yourself. */
export function AutomationEmailEditor({
  automationId,
  emailId,
  name: initialName,
  initial,
  canEdit,
  canTest,
  used,
  ai = false,
  pages,
}: {
  automationId: string
  emailId: string
  name: string
  initial: EmailContent
  canEdit: boolean
  canTest: boolean
  used: boolean
  ai?: boolean
  pages?: LinkablePage[]
}) {
  const router = useRouter()
  const [content, setContent] = useState(initial)
  const [name, setName] = useState(initialName)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const act = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) =>
    startTransition(async () => {
      setMessage(null)
      const r = await fn()
      setMessage(r.ok ? { ok: true, text: done } : { ok: false, text: r.error })
    })

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3">
          <div className="min-w-56 flex-1 space-y-1">
            <Label htmlFor="email-name">Nome dell’email (lo vedi solo tu)</Label>
            <Input id="email-name" value={name} onChange={e => setName(e.target.value)} />
          </div>
          <Button disabled={pending} onClick={() => act(() => saveAutomationEmail(emailId, { name, content }), 'Email salvata')}>
            <Save aria-hidden />
            Salva l’email
          </Button>
          {canTest && (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                act(() => sendTestEmail({ ...content, blocks: previewable(content.blocks) }), 'Prova in partenza: arriva nella tua casella tra poco')
              }
            >
              <Send aria-hidden />
              Mandami una prova
            </Button>
          )}
          {ai && <EmailDraftButton kind="automation" content={content} onApply={setContent} />}
          {!used && (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const r = await deleteAutomationEmail(automationId, emailId)
                  if (!r.ok) return setMessage({ ok: false, text: r.error })
                  router.push(`/automazioni/${automationId}`)
                })
              }
            >
              <Trash2 aria-hidden />
              Elimina l’email
            </Button>
          )}
        </div>
      )}
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-sm font-medium' : 'text-sm text-destructive'}>
          {message.text}
        </p>
      )}
      <EmailEditor value={content} onChange={setContent} readOnly={!canEdit} pages={pages} />
    </div>
  )
}
