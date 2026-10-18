import Link from 'next/link'

export const metadata = { title: 'Impostazioni' }

const SECTIONS = [
  { href: '/impostazioni/parti', title: 'Parti del CRM', text: 'Accendi o spegni fedeltà, ordini, trattative, campagne ed eventi.' },
  { href: '/impostazioni/utenti', title: 'Utenti', text: 'Invita collaboratori e scegli il loro ruolo.' },
  { href: '/impostazioni/campi', title: 'Campi personalizzati', text: 'Aggiungi le informazioni che servono al tuo lavoro.' },
  { href: '/impostazioni/etichette', title: 'Etichette', text: 'Le etichette colorate per classificare clienti e aziende.' },
  { href: '/impostazioni/siti', title: 'Siti collegati', text: 'Le chiavi con cui i tuoi siti mandano clienti, ordini e punti al CRM.' },
  { href: '/impostazioni/registro', title: 'Registro delle attività', text: 'Chi ha esportato, eliminato o cambiato qualcosa di importante.' },
  { href: '/impostazioni/esporta', title: 'Esporta tutti i dati', text: 'Scarica una copia completa dei dati della tua attività.' },
]

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Impostazioni</h1>
      <ul className="grid gap-3">
        {SECTIONS.map(s => (
          <li key={s.href}>
            <Link href={s.href} className="block rounded-md border p-4 hover:bg-accent">
              <span className="block font-medium">{s.title}</span>
              <span className="block text-sm text-muted-foreground">{s.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
