import { guardAny } from '@/lib/guard'
import Link from 'next/link'
import { Store } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { withUserDb } from '@/db/client'
import { birthdaysToday, loyaltyOverview } from '@/features/loyalty/desk'
import { LEVEL_LABEL, LEVEL_ORDER } from '@/features/loyalty/rules'
import { getAppContext } from '@/lib/context'
import { formatDateTime } from '@/lib/format'

export const metadata = { title: 'Fedeltà' }

export default async function LoyaltyPage() {
  const ctx = await getAppContext()
  guardAny(ctx, ['loyalty_desk', 'view'], ['loyalty_rules', 'view'])
  const [o, birthdays] = await withUserDb(
    ctx.userId,
    async tx => [await loyaltyOverview(tx, ctx.account.id), await birthdaysToday(tx, ctx.account.id)] as const,
  )
  return (
    <div className="space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Fedeltà</h1>
          <p className="text-muted-foreground">Raccolta punti, premi e livelli dei tuoi clienti.</p>
        </div>
        <Button size="lg" nativeButton={false} render={<Link href="/fedelta/cassa" />}>
          <Store aria-hidden />
          Apri la cassa
        </Button>
      </div>
      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border p-4">
          <span className="block text-3xl font-semibold">{o.members.toLocaleString('it-IT')}</span>
          <span className="text-sm text-muted-foreground">Iscritti</span>
        </div>
        <div className="rounded-lg border p-4">
          <span className="block text-3xl font-semibold">{o.pointsOutstanding.toLocaleString('it-IT')}</span>
          <span className="text-sm text-muted-foreground">Punti in circolazione</span>
        </div>
      </section>
      <section id="compleanni" className="scroll-mt-20 space-y-2">
        <h2 className="font-medium">Compleanni di oggi</h2>
        {birthdays.length === 0 ? (
          <p className="text-sm text-muted-foreground">Oggi nessun iscritto compie gli anni.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {birthdays.map(b => (
              <li key={b.contactId} className="flex items-center justify-between gap-3 p-3 text-sm">
                <Link href={`/contatti/${b.contactId}`} className="font-medium hover:underline">
                  {b.name}
                </Link>
                <span className="text-muted-foreground">{b.giftUsed ? 'Regalo già dato' : `${b.points.toLocaleString('it-IT')} punti`}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-2">
          <h2 className="font-medium">Clienti per livello</h2>
          <ul className="divide-y rounded-md border">
            {LEVEL_ORDER.map(l => (
              <li key={l} className="flex justify-between p-3 text-sm">
                <span>{LEVEL_LABEL[l]}</span>
                <span className="font-medium">{o.byLevel[l].toLocaleString('it-IT')}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="space-y-2">
          <h2 className="font-medium">Ultimi movimenti</h2>
          <ul className="divide-y rounded-md border">
            {o.latest.length === 0 && <li className="p-3 text-sm text-muted-foreground">Ancora nessun movimento.</li>}
            {o.latest.map(m => (
              <li key={m.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <span className="min-w-0">
                  <Link href={`/contatti/${m.contactId}`} className="font-medium hover:underline">
                    {m.name}
                  </Link>
                  <span className="block text-muted-foreground">
                    {m.label} · {formatDateTime(m.createdAt)}
                  </span>
                </span>
                <span className={m.delta >= 0 ? 'font-medium' : 'font-medium text-destructive'}>
                  {m.delta > 0 ? '+' : ''}
                  {m.delta}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
