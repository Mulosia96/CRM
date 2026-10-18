import Link from 'next/link'
import { Building2, Tag, Upload, UserPlus, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { homeStats } from '@/features/home/stats'
import { formatEuro } from '@/lib/money'
import { getAppContext } from '@/lib/context'
import { SOURCE_LABEL } from '@/lib/format'

export const metadata = { title: 'Inizio' }

function Stat({ label, value, href }: { label: string; value: number | string; href?: string }) {
  const body = (
    <>
      <span className="block text-3xl font-semibold">{typeof value === 'number' ? value.toLocaleString('it-IT') : value}</span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </>
  )
  return href ? (
    <Link href={href} className="rounded-lg border p-4 hover:bg-accent">
      {body}
    </Link>
  ) : (
    <div className="rounded-lg border p-4">{body}</div>
  )
}

export default async function HomePage() {
  const ctx = await getAppContext()
  const s = await withUserDb(ctx.userId, tx => homeStats(tx, ctx.account.id))
  const empty = s.contacts === 0 && s.companies === 0

  return (
    <div className="space-y-6 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Ciao!</h1>
        <p className="text-muted-foreground">Ecco com’è messo il CRM di {ctx.account.name}.</p>
      </div>

      {empty ? (
        <section className="space-y-3 rounded-lg border border-dashed p-6">
          <h2 className="text-lg font-medium">Iniziamo: porta qui i tuoi clienti</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Button size="lg" className="h-auto py-4" nativeButton={false} render={<Link href="/importa" />}>
              <Upload aria-hidden />
              Importa i tuoi clienti
            </Button>
            <Button size="lg" variant="outline" className="h-auto py-4" nativeButton={false} render={<Link href="/contatti/nuovo" />}>
              <UserPlus aria-hidden />
              Aggiungi un contatto
            </Button>
            <Button size="lg" variant="outline" className="h-auto py-4" nativeButton={false} render={<Link href="/impostazioni/etichette" />}>
              <Tag aria-hidden />
              Crea un’etichetta
            </Button>
          </div>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Persone" value={s.contacts} href="/contatti" />
            <Stat label="Aziende" value={s.companies} href="/aziende" />
            <Stat label="Nuove persone questo mese" value={s.newContactsThisMonth} />
            <Stat label="Con consenso alle email" value={s.withEmailConsent} />
            {ctx.account.modules.orders && <Stat label="Vendite di questo mese" value={formatEuro(s.salesThisMonthCents)} href="/ordini" />}
            {ctx.account.modules.loyalty && <Stat label="Iscritti alla fedeltà" value={s.loyaltyMembers} href="/fedelta" />}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="space-y-2">
              <h2 className="flex items-center gap-2 font-medium">
                <Users className="size-4" aria-hidden />
                Da dove arrivano le persone
              </h2>
              <ul className="divide-y rounded-md border">
                {s.bySource.map(b => (
                  <li key={b.source} className="flex justify-between p-3 text-sm">
                    <span>{SOURCE_LABEL[b.source] ?? b.source}</span>
                    <span className="font-medium">{b.count.toLocaleString('it-IT')}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="space-y-2">
              <h2 className="flex items-center gap-2 font-medium">
                <Building2 className="size-4" aria-hidden />
                Segmenti
              </h2>
              {s.segments.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nessun segmento. Crealo dai filtri sopra l’elenco dei{' '}
                  <Link href="/contatti" className="underline">
                    contatti
                  </Link>
                  .
                </p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {s.segments.map(seg => (
                    <li key={seg.id}>
                      <Link href={`/segmenti/${seg.id}`} className="flex justify-between p-3 text-sm hover:bg-accent">
                        <span>{seg.name}</span>
                        <span className="font-medium">{seg.count === null ? 'da correggere' : seg.count.toLocaleString('it-IT')}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
