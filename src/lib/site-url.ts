import 'server-only'
import { headers } from 'next/headers'

/**
 * Public address of the app for links in emails. NEXT_PUBLIC_SITE_URL in production;
 * in development it falls back to the address the request came to.
 */
export async function siteUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL
  if (configured) return configured.replace(/\/$/, '')
  const h = await headers()
  return h.get('origin') ?? `http://${h.get('host') ?? 'localhost:3000'}`
}
