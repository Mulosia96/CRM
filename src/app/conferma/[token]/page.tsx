import { redirect } from 'next/navigation'
import { AuthFrame } from '@/components/auth/auth-frame'
import { Button } from '@/components/ui/button'
import { confirmSubscription } from '@/features/email/unsubscribe'

export const metadata = { title: 'Conferma l’iscrizione', robots: { index: false } }

async function confirm(token: string) {
  'use server'
  const r = await confirmSubscription(token)
  redirect(`/conferma/${token}?esito=${r.ok ? (r.data.already ? 'gia' : 'ok') : 'no'}&lista=${encodeURIComponent(r.ok ? r.data.list : '')}`)
}

/**
 * Double opt-in (design 2026-11-02 §5.2). The subscription is confirmed by the button, not by opening the link:
 * mail scanners (Outlook Safe Links, antivirus) open every link by themselves, a person clicks.
 */
export default async function ConfirmPage({ params, searchParams }: PageProps<'/conferma/[token]'>) {
  const { token } = await params
  const { esito, lista } = await searchParams
  const list = typeof lista === 'string' && lista ? lista : null

  return (
    <AuthFrame name="Iscrizione">
      <section className="w-full max-w-md space-y-4 rounded-xl border bg-card p-6">
        {esito === 'ok' || esito === 'gia' ? (
          <>
            <h1 className="text-xl font-semibold tracking-tight">{esito === 'ok' ? `Iscrizione confermata a ${list}` : `Sei già iscritto a ${list}`}</h1>
            <p className="text-sm text-muted-foreground">Riceverai le prossime email. In fondo a ognuna c’è il link per smettere quando vuoi.</p>
          </>
        ) : esito === 'no' ? (
          <>
            <h1 className="text-xl font-semibold tracking-tight">Link non più valido</h1>
            <p className="text-sm text-muted-foreground">Iscriviti di nuovo dal modulo del sito: ti arriverà un link nuovo.</p>
          </>
        ) : (
          <form action={confirm.bind(null, token)} className="space-y-4">
            <h1 className="text-xl font-semibold tracking-tight">Conferma l’iscrizione</h1>
            <p className="text-sm text-muted-foreground">Un ultimo passo: conferma che vuoi ricevere le email.</p>
            <Button type="submit" size="lg" className="w-full">
              Conferma l’iscrizione
            </Button>
          </form>
        )}
      </section>
    </AuthFrame>
  )
}
