import 'server-only'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { requirePermission } from '@/features/members/permissions'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import type { ServiceCtx } from '@/lib/service-ctx'

const BUCKET = 'email-images'
const MAX_BYTES = 2 * 1024 * 1024
const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }

/**
 * An image for the emails (logo, photos): stored in Supabase Storage under the business, readable by anyone
 * with the link (mail programs download it). Written only from the server.
 */
export async function uploadEmailImageFor(ctx: ServiceCtx, file: File): Promise<ActionResult<{ url: string }>> {
  // Emails, and since tappa 13 landing pages and the thank-you emails of the forms.
  const denied = requirePermission(ctx, 'campaigns', 'edit') && requirePermission(ctx, 'sites', 'edit')
  if (denied) return denied
  const ext = TYPES[file.type]
  if (!ext) return fail('Carica un’immagine PNG, JPG, GIF o WEBP', 'invalid')
  if (file.size > MAX_BYTES) return fail('L’immagine supera 2 MB: riducila e riprova', 'invalid')
  const storage = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from(BUCKET)
  const path = `${ctx.accountId}/${randomUUID()}.${ext}`
  const { error } = await storage.upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false })
  if (error) return fail('Non è stato possibile caricare l’immagine. Riprova.', 'invalid')
  return ok({ url: storage.getPublicUrl(path).data.publicUrl })
}
