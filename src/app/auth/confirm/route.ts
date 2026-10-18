import type { EmailOtpType } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'

const TYPES: EmailOtpType[] = ['invite', 'signup', 'magiclink', 'recovery', 'email_change', 'email']

/**
 * Landing point of email links that carry a token hash (the invitation email template):
 * verifies the token, opens the session and continues to `next`.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const next = searchParams.get('next') ?? '/inizio'
  // Only same-site relative paths, so the link cannot send the user elsewhere.
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/inizio'

  if (tokenHash && type && TYPES.includes(type)) {
    const supabase = await createSupabaseServerClient()
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
    if (!error) return NextResponse.redirect(`${origin}${safeNext}`)
  }
  return NextResponse.redirect(`${origin}/accedi?errore=link`)
}
