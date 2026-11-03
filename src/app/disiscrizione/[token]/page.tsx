import { AuthFrame } from '@/components/auth/auth-frame'
import { Button } from '@/components/ui/button'
import { unsubscribeOptions } from '@/features/email/unsubscribe'
import { saveUnsubscribe } from './actions'

export const metadata = { title: 'Le tue email', robots: { index: false } }

/** Reached from the link at the bottom of every promotional email (design 2026-11-02 §5.2): one page per person and business. */
export default async function UnsubscribePage({ params, searchParams }: PageProps<'/disiscrizione/[token]'>) {
  const { token } = await params
  const { fatto } = await searchParams
  const o = await unsubscribeOptions(token)

  if (!o) {
    return (
      <AuthFrame>
        <section className="w-full max-w-md space-y-2 rounded-xl border bg-card p-6">
          <h1 className="text-xl font-semibold tracking-tight">Link non valido</h1>
          <p className="text-sm text-muted-foreground">Il link non funziona più. Rispondi all’email che hai ricevuto per chiedere di non riceverne altre.</p>
        </section>
      </AuthFrame>
    )
  }

  return (
    <AuthFrame name={o.business}>
      <section className="w-full max-w-md space-y-4 rounded-xl border bg-card p-6">
        <h1 className="text-xl font-semibold tracking-tight">Le email di {o.business}</h1>
        {fatto && (
          <p role="status" className="rounded-lg border border-success/50 bg-success/10 p-3 text-sm">
            {fatto === 'uscito' ? 'Fatto: non riceverai più queste email.' : 'Le tue scelte sono salvate.'}
          </p>
        )}
        {o.isTest ? (
          <p className="text-sm text-muted-foreground">Questa era un’email di prova: qui chi la riceve sceglie da quali liste uscire.</p>
        ) : (
          <form action={saveUnsubscribe.bind(null, token)} className="space-y-4">
            {o.lists.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm text-muted-foreground">Togli la spunta dalle liste da cui vuoi uscire.</legend>
                {o.lists.map(l => (
                  <label key={l.id} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
                    <input type="checkbox" name="keep" value={l.id} defaultChecked={l.subscribed} disabled={!l.subscribed} className="size-5 accent-primary" />
                    <span className="flex-1">{l.name}</span>
                    {!l.subscribed && <span className="text-muted-foreground">Non iscritto</span>}
                  </label>
                ))}
              </fieldset>
            )}
            {o.generalConsent && (
              <label className="flex items-center gap-3 rounded-lg border p-3 text-sm">
                <input type="checkbox" name="none" className="size-5 accent-primary" />
                <span>Nessuna email promozionale da {o.business}</span>
              </label>
            )}
            {!o.generalConsent && o.lists.every(l => !l.subscribed) ? (
              <p className="text-sm text-muted-foreground">Non riceverai email promozionali da {o.business}.</p>
            ) : (
              <Button type="submit" size="lg" className="w-full">
                Salva le mie scelte
              </Button>
            )}
          </form>
        )}
      </section>
    </AuthFrame>
  )
}
