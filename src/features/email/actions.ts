'use server'

import { revalidatePath } from 'next/cache'
import { withUserDb } from '@/db/client'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { currentServiceCtx } from '@/lib/service-ctx'
import { emailSchema, type EmailContent } from './blocks'
import { brandFrom } from './brand'
import { uploadEmailImageFor } from './images'
import { renderEmail } from './render'
import { getEmailSettings, saveEmailSettingsFor, saveSendingRulesFor, type EmailStyle, type SendingRules } from './settings'
import { sendSingleEmailFor } from './single'
import { saveTemplateFor } from './templates-saved'

export async function saveEmailStyle(style: EmailStyle): Promise<ActionResult<null>> {
  const r = await saveEmailSettingsFor(await currentServiceCtx(), style)
  if (r.ok) revalidatePath('/impostazioni/email')
  return r
}

export async function saveSendingRules(rules: SendingRules): Promise<ActionResult<null>> {
  const r = await saveSendingRulesFor(await currentServiceCtx(), rules)
  if (r.ok) revalidatePath('/impostazioni/email')
  return r
}

export async function uploadEmailImage(form: FormData): Promise<ActionResult<{ url: string }>> {
  const file = form.get('file')
  if (!(file instanceof File)) return fail('Scegli un’immagine', 'invalid')
  return uploadEmailImageFor(await currentServiceCtx(), file)
}

export async function saveTemplate(input: { name: string; category: 'altro'; content: EmailContent }): Promise<ActionResult<{ id: string }>> {
  return saveTemplateFor(await currentServiceCtx(), input)
}

/** Example values shown in previews (design 2026-11-02 §5.1): never the data of a real person. */
const SAMPLE_MERGE = { nome: 'Mario', punti: 120, livello: 'Fedele', premio: 'Caffè omaggio' } as const

/**
 * HTML of an email with the example person, for the previews of the editor and of the style page.
 * `style` previews unsaved changes of the style page.
 */
export async function previewEmail(content: EmailContent, style?: Partial<EmailStyle>): Promise<ActionResult<{ html: string }>> {
  const ctx = await currentServiceCtx()
  const denied = requirePermission(ctx, 'campaigns', 'view')
  if (denied) return denied
  const parsed = emailSchema.safeParse(content)
  if (!parsed.success) return fail(parsed.error.issues[0].message, 'invalid')
  const saved = await withUserDb(ctx.userId, tx => getEmailSettings(tx, ctx.accountId))
  const s = { ...saved, ...style }
  const brand = brandFrom(
    {
      senderName: s.senderName,
      logoUrl: s.logoUrl || null,
      primaryColor: /^#[0-9a-f]{6}$/i.test(s.primaryColor) ? s.primaryColor : saved.primaryColor,
      footerText: s.footerText,
    },
    saved.senderName,
  )
  const { html } = renderEmail(parsed.data, {
    brand,
    merge: { ...SAMPLE_MERGE, attivita: brand.senderName, sito: s.website || 'https://esempio.it' },
    promotional: true,
    unsubscribeUrl: 'https://esempio.it/disiscrizione',
  })
  return ok({ html })
}

/** "Scrivi un'email" from the contact page. */
export async function sendSingleEmail(contactId: string, message: { subject: string; text: string }): Promise<ActionResult<null>> {
  const r = await sendSingleEmailFor(await currentServiceCtx(), contactId, message)
  if (r.ok) revalidatePath(`/contatti/${contactId}`)
  return r
}
