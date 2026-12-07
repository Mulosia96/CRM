// The posts of the week (tappa 17, Task 3): every Monday the worker prepares two posts from fixed texts written by us
// (never by the AI), in rotation: a number from the market study, a practical tip, the invitation to the free check.
// Pure: the worker passes the studies, the rotation and the week; the posts come out ready to save.

import type { MarketCounts, WeeklyPosts } from '@/db/schema'
import { pct } from './market'

export type StudyFact = { plural: string; area: string; counts: MarketCounts }

export type WeeklyPost = { title: string; body: string; channels: string[]; scheduledAt: string; link: string | null; kind: PostKind }
export type PostKind = 'dato' | 'consiglio' | 'invito'

/** The order of the kinds: two a week, so a full turn is three weeks. */
export const ROTATION: PostKind[] = ['dato', 'consiglio', 'consiglio', 'invito', 'dato', 'consiglio']

/** Practical tips, the same things the free check looks at. */
export const TIPS: { title: string; body: string }[] = [
  {
    title: 'Il lucchetto',
    body: 'Il tuo sito ha il lucchetto accanto all’indirizzo? Senza HTTPS Chrome scrive «Non sicuro» a chi lo apre, e Google lo mette più in basso. Il certificato oggi è gratuito: va solo attivato.',
  },
  {
    title: 'Dal telefono',
    body: 'Quasi 8 visite su 10 a un’attività locale arrivano dal telefono. Prova ad aprire il tuo sito dallo smartphone: si legge senza ingrandire? Il numero si tocca per chiamare?',
  },
  {
    title: 'La scheda Google',
    body: 'Chi cerca «vicino a me» vede prima la scheda Google, poi il sito. Orari giusti, foto recenti e il link al sito sono gratis e fanno la differenza tra una chiamata e un concorrente.',
  },
  {
    title: 'Le recensioni',
    body: 'Le recensioni recenti contano più di quelle vecchie. Un QR sul bancone e una frase gentile alla fine del servizio bastano: «Ci lasci una recensione? Ci aiuta tantissimo».',
  },
  {
    title: 'Solo Facebook?',
    body: 'Una pagina Facebook non è un sito: su Google compare poco e le regole le decide Facebook. Un sito semplice, collegato ai social, è casa tua.',
  },
  {
    title: 'WhatsApp con un tocco',
    body: 'Un pulsante WhatsApp sul sito trasforma chi guarda in chi scrive. Costa cinque minuti e funziona benissimo per prenotazioni e preventivi.',
  },
  {
    title: 'Il titolo per Google',
    body: 'Il titolo della pagina è quello che si legge nei risultati di Google. «Home» non dice niente: meglio nome, cosa fai e dove, per esempio «Pizzeria Da Mario, pizza al taglio a Milano».',
  },
  {
    title: 'Gli orari delle feste',
    body: 'A ogni festa tanti trovano su Google «aperto» e poi la serranda chiusa. Aggiornare gli orari speciali sulla scheda Google richiede un minuto e salva una recensione negativa.',
  },
  {
    title: 'Le foto',
    body: 'Le schede Google con più foto ricevono più richieste di indicazioni e più chiamate. Foto vere, luminose, del locale e dei prodotti: meglio dieci normali che una perfetta.',
  },
  {
    title: 'La velocità',
    body: 'Se il sito ci mette più di tre secondi ad aprirsi, metà delle persone se ne va. Immagini troppo pesanti sono la causa più comune, e si sistemano in fretta.',
  },
]

const INVITES: { title: string; body: string }[] = [
  {
    title: 'Analisi gratuita',
    body: 'Vuoi sapere come se la cava la tua attività online? Scrivi l’indirizzo del sito o il nome dell’attività: in pochi secondi vedi un punteggio per il sito, i social e la scheda Google, con cosa sistemare. Gratis, senza registrazione.',
  },
  {
    title: 'La bozza gratis',
    body: 'Non hai un sito, o quello che hai non ti convince? Fai l’analisi gratuita e chiedimi la bozza: la vedi prima di decidere qualsiasi cosa.',
  },
]

function factPost(f: StudyFact): { title: string; body: string } {
  const without = f.counts.socialOnly + f.counts.nothing
  const share = pct(without, f.counts.total)
  const social = f.counts.socialOnly > 0 ? ` ${f.counts.socialOnly} hanno solo una pagina social.` : ''
  const sample =
    f.counts.sample && f.counts.sample.analysed >= 5 && f.counts.sample.avgScore !== null
      ? ` Dei siti che ho analizzato, il punteggio medio è ${f.counts.sample.avgScore} su 100.`
      : ''
  return {
    title: `Il dato: ${f.plural} a ${f.area}`,
    body: `Su ${f.counts.total} ${f.plural} a ${f.area}, ${without} non hanno un sito (${share}%).${social}${sample} Chi ti cerca su Google trova prima chi c’è. Vuoi vedere come sei messo? L’analisi è gratuita.`,
  }
}

/** Monday (Rome date, YYYY-MM-DD) plus `days` (1 = Monday ... 7 = Sunday) at `time`, as 'YYYY-MM-DDTHH:mm'. */
export function dayOfWeek(monday: string, day: number, time: string): string {
  const [y, m, d] = monday.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + (day - 1)))
  return `${dt.toISOString().slice(0, 10)}T${time}`
}

/**
 * The two posts of the week starting on `monday`. A "number" turn without studies becomes a tip; the studies are used
 * in turn too, so the same number does not come back every week.
 */
export function weeklyPosts(p: { monday: string; settings: WeeklyPosts; rotation: number; studies: StudyFact[] }): WeeklyPost[] {
  const days = [...new Set(p.settings.days)].filter(d => d >= 1 && d <= 7).sort()
  const slots = (days.length ? days : [2, 4]).slice(0, 2)
  return slots.map((day, i) => {
    const turn = p.rotation + i
    let kind = ROTATION[turn % ROTATION.length]
    const usable = p.studies.filter(s => s.counts.total > 0)
    if (kind === 'dato' && usable.length === 0) kind = 'consiglio'
    const text =
      kind === 'dato'
        ? factPost(usable[Math.floor(turn / ROTATION.length + turn) % usable.length])
        : kind === 'invito'
          ? INVITES[Math.floor(turn / ROTATION.length) % INVITES.length]
          : TIPS[turn % TIPS.length]
    return {
      title: `Settimana: ${text.title}`,
      body: kind === 'consiglio' && p.settings.link ? `${text.body} Vuoi un controllo gratuito? Link qui sotto.` : text.body,
      channels: p.settings.channels,
      scheduledAt: dayOfWeek(p.monday, day, p.settings.time),
      link: p.settings.link,
      kind,
    }
  })
}
