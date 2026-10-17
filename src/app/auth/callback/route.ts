import { NextResponse, type NextRequest } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'

/** Landing point of every email link (confirmation, magic link, password reset). */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl
  const code = searchParams.get('code')
  const next = searchParams.get('next') ?? '/inizio'
  // Only same-site relative paths, so the link cannot send the user elsewhere.
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/inizio'

  if (code) {
    const supabase = await createSupabaseServerClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(`${origin}${safeNext}`)
  }
  return NextResponse.redirect(`${origin}/accedi?errore=link`)
}
