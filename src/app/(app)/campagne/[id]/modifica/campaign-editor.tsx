'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { ArrowRight, Save, Send } from 'lucide-react'
import { AudiencePicker } from '@/components/campaigns/audience-picker'
import { EmailEditor } from '@/components/email-editor/email-editor'
import { previewable } from '@/components/email-editor/block-meta'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { saveCampaignDraft, sendTestEmail } from '@/features/campaigns/actions'
import { saveTemplate } from '@/features/email/actions'
import type { Audience } from '@/db/schema'
import type { EmailContent } from '@/features/email/blocks'
import { EmailDraftButton } from '@/components/ai/email-draft-dialog'

/** The draft of a campaign: its email in the block editor, saved by hand, with a test email and "save as template". */
export function CampaignEditor({
  id,
  name: initialName,
  initial,
  audience: initialAudience,
  lists,
  segments,
  canEdit,
  ai = false,
}: {
  id: string
  name: string
  initial: EmailContent
  audience: Audience
  lists: { id: string; name: string; detail?: string }[]
  segments: { id: string; name: string }[]
  canEdit: boolean
  /** The assistant can write drafts (plan tappa 9, Task 5). */
  ai?: boolean
}) {
  const router = useRouter()
  const [content, setContent] = useState(initial)
  const [audience, setAudience] = useState(initialAudience)
  const [name, setName] = useState(initialName)
  const [templateName, setTemplateName] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()

  const act = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) =>
    startTransition(async () => {
      setMessage(null)
      const r = await fn()
      setMessage(r.ok ? { ok: true, text: done } : { ok: false, text: r.error })
    })
  const ready = { ...content, blocks: previewable(content.blocks) }

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3">
          <div className="min-w-56 flex-1 space-y-1">
            <Label htmlFor="campaign-name">Nome della campagna (lo vedi solo tu)</Label>
            <Input id="campaign-name" value={name} onChange={e => setName(e.target.value)} />
          </div>
          <Button disabled={pending} onClick={() => act(() => saveCampaignDraft(id, { name, content, audience }), 'Bozza salvata')}>
            <Save aria-hidden />
            Salva la bozza
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => act(() => sendTestEmail(ready), 'Prova in partenza: arriva nella tua casella tra poco')}>
            <Send aria-hidden />
            Mandami una prova
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => setTemplateName(templateName === null ? name : null)}>
            Salva come modello
          </Button>
          {ai && <EmailDraftButton kind="campaign" content={content} onApply={setContent} />}
        </div>
      )}
      {templateName !== null && (
        <form
          className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3"
          onSubmit={e => {
            e.preventDefault()
            act(async () => {
              const r = await saveTemplate({ name: templateName, category: 'altro', content: ready })
              if (r.ok) setTemplateName(null)
              return r
            }, 'Modello salvato: lo trovi tra “I tuoi modelli”')
          }}
        >
          <div className="min-w-56 flex-1 space-y-1">
            <Label htmlFor="template-name">Nome del modello</Label>
            <Input id="template-name" value={templateName} onChange={e => setTemplateName(e.target.value)} />
          </div>
          <Button type="submit" disabled={pending}>
            Salva il modello
          </Button>
        </form>
      )}
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-sm font-medium' : 'text-sm text-destructive'}>
          {message.text}
        </p>
      )}
      <EmailEditor value={content} onChange={setContent} readOnly={!canEdit} />
      <section aria-labelledby="audience-title" className="space-y-2">
        <h2 id="audience-title" className="text-lg font-semibold">
          A chi
        </h2>
        <AudiencePicker value={audience} onChange={setAudience} lists={lists} segments={segments} disabled={!canEdit} />
      </section>
      {canEdit && (
        <div className="flex justify-end">
          <Button
            size="lg"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setMessage(null)
                const r = await saveCampaignDraft(id, { name, content, audience })
                if (!r.ok) return setMessage({ ok: false, text: r.error })
                router.push(`/campagne/${id}/riepilogo`)
              })
            }
          >
            Vai al riepilogo
            <ArrowRight aria-hidden />
          </Button>
        </div>
      )}
    </div>
  )
}
