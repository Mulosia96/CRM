'use server'

import { redirect } from 'next/navigation'
import { applyUnsubscribe, unsubscribeOptions } from '@/features/email/unsubscribe'

/** Saves the choices of the unsubscribe page: unticked lists are left; "nessuna email" takes away the general consent. */
export async function saveUnsubscribe(token: string, form: FormData) {
  const options = await unsubscribeOptions(token)
  if (!options) redirect(`/disiscrizione/${token}`)
  const keep = new Set(form.getAll('keep').map(String))
  const none = form.get('none') === 'on'
  const leave = options.lists.filter(l => l.subscribed && !keep.has(l.id)).map(l => l.id)
  await applyUnsubscribe(token, none ? 'all' : { lists: leave })
  redirect(`/disiscrizione/${token}?fatto=${none || leave.length > 0 ? 'uscito' : 'salvato'}`)
}
