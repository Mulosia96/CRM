import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const PUBLIC_PATHS = ['/accedi', '/registrati', '/auth', '/password']

/** Called by connected sites, visitors and email recipients: the site key, the public form or a signed token is the authentication. */
const OPEN_PATHS = ['/api/v1', '/api/billing/webhook', '/api/forms', '/api/pagine', '/f', '/e', '/p', '/api/email', '/disiscrizione', '/conferma', '/condizioni', '/accordo-dati', '/privacy', '/fornitori']

const under = (path: string, prefixes: string[]) => prefixes.some(p => path === p || path.startsWith(p + '/'))

/** Refreshes the Supabase session cookie on every request and sends anonymous visitors to /accedi. */
export async function proxy(request: NextRequest) {
  if (under(request.nextUrl.pathname, OPEN_PATHS)) return NextResponse.next()
  let response = NextResponse.next({ request })

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      },
    },
  })

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const path = request.nextUrl.pathname
  const isPublic = under(path, PUBLIC_PATHS)
  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/accedi'
    url.search = ''
    return NextResponse.redirect(url)
  }
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
}
