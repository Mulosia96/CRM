'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { LEGAL_VERSIONS } from '@/features/legal/documents'
import { siteUrl } from '@/lib/site-url'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { signupAllowed } from '@/lib/signup-allowlist'

export type AuthFormState = { error?: string; message?: string }

const credentials = z.object({
  email: z.string().trim().toLowerCase().email('Scrivi un indirizzo email valido'),
  password: z.string().min(8, 'La password deve avere almeno 8 caratteri'),
})

const emailOnly = z.object({ email: credentials.shape.email })

const origin = siteUrl

function firstError(e: z.ZodError): string {
  return e.issues[0]?.message ?? 'Dati non validi'
}

export async function signIn(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const parsed = credentials.safeParse({ email: form.get('email'), password: form.get('password') })
  if (!parsed.success) return { error: firstError(parsed.error) }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) return { error: 'Email o password non corretti' }
  redirect('/inizio')
}

export async function signUp(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const parsed = credentials.safeParse({ email: form.get('email'), password: form.get('password') })
  if (!parsed.success) return { error: firstError(parsed.error) }
  if (form.get('accept') !== 'on') return { error: 'Per creare l’account accetta le condizioni e l’accordo sul trattamento dei dati' }
  if (!signupAllowed(parsed.data.email)) return { error: 'Le iscrizioni sono chiuse per ora. Se hai ricevuto un invito, usa il link nell’email.' }
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    // The versions accepted now: they are recorded for the account when it is created (plan tappa 8, Task 2).
    options: { emailRedirectTo: `${await origin()}/auth/callback?next=/benvenuto`, data: { legal: { ...LEGAL_VERSIONS, at: new Date().toISOString() } } },
  })
  if (error) return { error: 'Non è stato possibile creare l’account. Riprova tra poco.' }
  if (!data.session) return { message: 'Ti abbiamo mandato una email: apri il link per confermare l’indirizzo.' }
  redirect('/benvenuto')
}

export async function sendMagicLink(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const parsed = emailOnly.safeParse({ email: form.get('email') })
  if (!parsed.success) return { error: firstError(parsed.error) }
  const supabase = await createSupabaseServerClient()
  await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: { shouldCreateUser: false, emailRedirectTo: `${await origin()}/auth/callback?next=/inizio` },
  })
  // Same answer whether or not the address exists, so nobody can probe for accounts.
  return { message: 'Se l’indirizzo è registrato, ti abbiamo mandato un link per entrare.' }
}

export async function sendPasswordReset(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const parsed = emailOnly.safeParse({ email: form.get('email') })
  if (!parsed.success) return { error: firstError(parsed.error) }
  const supabase = await createSupabaseServerClient()
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await origin()}/auth/callback?next=/password/nuova`,
  })
  return { message: 'Se l’indirizzo è registrato, ti abbiamo mandato un link per scegliere una nuova password.' }
}

export async function updatePassword(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const parsed = credentials.shape.password.safeParse(form.get('password'))
  if (!parsed.success) return { error: firstError(parsed.error) }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.auth.updateUser({ password: parsed.data })
  if (error) return { error: 'Il link è scaduto. Chiedine uno nuovo.' }
  redirect('/inizio')
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient()
  await supabase.auth.signOut()
  redirect('/accedi')
}
