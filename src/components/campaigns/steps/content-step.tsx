'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { LayoutTemplate, Send } from 'lucide-react'
import { EmailDraftButton } from '@/components/ai/email-draft-dialog'
import { previewable } from '@/components/email-editor/block-meta'
import { EmailEditor } from '@/components/email-editor/email-editor'
import type { LinkablePage } from '@/components/email-editor/block-panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { chooseCampaignContent, saveCampaignDraft, sendTestEmail } from '@/features/campaigns/actions'
import type { ContentSource } from '@/features/campaigns/service'
import { saveTemplate } from '@/features/email/actions'
import type { EmailContent } from '@/features/email/blocks'
import { TemplateGallery, type GalleryTemplates } from '../template-gallery'
import { useStepSave } from './step-shell'

const AUTOSAVE_MS = 30_000

/**
 * Step 3, "Contenuto": first a template or the blank page, then the email in the block editor (subject, preview on
 * phone and computer), a test to yourself, "save as template" and the assistant when it is on. Saved every 30 seconds.
 */
export function ContentStep({
  campaignId,
  chosen: initiallyChosen,
  initial,
  templates,
  canEdit,
  ai,
  pages,
}: {
  campaignId: string
  chosen: boolean
  initial: EmailContent
  templates: GalleryTemplates
  canEdit: boolean
  ai: boolean
  pages?: LinkablePage[]
}) {
  const router = useRouter()
  const [content, setContent] = useState(initial)
  const [chosen, setChosen] = useState(initiallyChosen)
  const [picking, setPicking] = useState(!initiallyChosen)
  const [templateName, setTemplateName] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const saved = useRef(JSON.stringify(initial))

  const save = async () => {
    if (!chosen || !canEdit) return { ok: true as const }
    const now = JSON.stringify(content)
    if (now === saved.current) return { ok: true as const }
    const r = await saveCampaignDraft(campaignId, { content })
    if (r.ok) saved.current = now
    return r
  }
  useStepSave(save)

  // Saved by itself while the person writes, so a closed tab loses at most half a minute.
  const latestSave = useRef(save)
  useEffect(() => {
    latestSave.current = save
  })
  useEffect(() => {
    const t = setInterval(() => void latestSave.current(), AUTOSAVE_MS)
    return () => clearInterval(t)
  }, [])

  const act = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) =>
    startTransition(async () => {
      setMessage(null)
      const r = await fn()
      setMessage(r.ok ? { ok: true, text: done } : { ok: false, text: r.error })
    })
  const pick = (from: ContentSource) =>
    startTransition(async () => {
      setMessage(null)
      const r = await chooseCampaignContent(campaignId, from)
      if (!r.ok) return setMessage({ ok: false, text: r.error })
      saved.current = JSON.stringify(r.data)
      setContent(r.data)
      setChosen(true)
      setPicking(false)
    })
  const ready = { ...content, blocks: previewable(content.blocks) }

  if (picking && canEdit) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">Scegli da dove partire: potrai cambiare tutto nell’editor.</p>
          {chosen && (
            <Button variant="outline" size="sm" onClick={() => setPicking(false)}>
              Torna alla tua email
            </Button>
          )}
        </div>
        {chosen && (
          <p role="status" className="rounded-lg border border-warning/60 bg-warning/10 p-2 text-sm">
            Se scegli un altro modello, l’email che hai scritto viene sostituita.
          </p>
        )}
        {message && !message.ok && (
          <p role="alert" className="text-sm text-destructive">
            {message.text}
          </p>
        )}
        <TemplateGallery {...templates} disabled={pending} onPick={pick} />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
          <Button variant="outline" disabled={pending} onClick={() => act(() => sendTestEmail(ready), 'Prova in partenza: arriva nella tua casella tra poco')}>
            <Send aria-hidden />
            Mandami una prova
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => setTemplateName(templateName === null ? content.subject : null)}>
            Salva come modello
          </Button>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              setPicking(true)
              // The templates saved meanwhile appear too.
              router.refresh()
            }}
          >
            <LayoutTemplate aria-hidden />
            Cambia modello
          </Button>
          {ai && <EmailDraftButton kind="campaign" content={content} onApply={setContent} />}
          <span className="ml-auto text-xs text-muted-foreground">Si salva da sola mentre scrivi e quando cambi passo.</span>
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
      {/* Cleaned on the server before it reaches the page: whatever path the content took, no script runs in the editor. */}
      <EmailEditor value={content} onChange={setContent} readOnly={!canEdit} pages={pages} />
    </div>
  )
}
