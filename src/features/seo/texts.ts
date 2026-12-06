import type { CheckStatus, SeoCheck, SeoGroup } from './checks'

// What each check means, in simple words (tappa 15): title, what is wrong or right, why it matters, how to fix it.
// Written by us, never by the AI. Shared by the page and the PDF.

export const GROUP_LABEL: Record<SeoGroup, string> = {
  sicurezza: 'Sicurezza',
  telefono: 'Da telefono',
  google: 'Google',
  velocita: 'Velocità',
  contatti: 'Contatti e regole',
}

type D = Record<string, unknown>
type Text = { title: string; ok: string | ((d: D) => string); ko: string | ((d: D, s: CheckStatus) => string); why: string; fix: string }

const n = (d: D, k: string) => Number(d[k] ?? 0)
const plural = (x: number, one: string, many: string) => (x === 1 ? one : many)
const pages = (d: D) => {
  const list = (d.pages as string[] | undefined) ?? []
  return list.length ? ` (${list.slice(0, 3).join(', ')}${list.length > 3 ? '…' : ''})` : ''
}

export const CHECK_TEXT: Record<string, Text> = {
  https: {
    title: 'Connessione sicura (HTTPS)',
    ok: 'Il sito usa HTTPS: il lucchetto c’è.',
    ko: 'Il sito non usa HTTPS. Chrome lo segna come «Non sicuro».',
    why: 'Google penalizza i siti senza HTTPS e i visitatori si fidano meno.',
    fix: 'Attivare il certificato gratuito (Let’s Encrypt) dal pannello dell’hosting e portare tutto il sito su https.',
  },
  redirect_https: {
    title: 'Versione senza https',
    ok: 'Chi scrive l’indirizzo con http:// arriva sulla versione sicura.',
    ko: 'Chi apre l’indirizzo con http:// resta sulla versione non sicura.',
    why: 'Google può vedere due siti uguali e i visitatori finiscono sulla versione «Non sicuro».',
    fix: 'Impostare sull’hosting il reindirizzamento automatico (301) da http a https.',
  },
  contenuti_misti: {
    title: 'Contenuti non protetti',
    ok: 'Tutte le risorse arrivano in modo sicuro.',
    ko: d => `${n(d, 'n')} ${plural(n(d, 'n'), 'risorsa arriva', 'risorse arrivano')} con http:// (immagini, script o stili): il browser può bloccarle.`,
    why: 'Il lucchetto sparisce e alcune parti della pagina possono non vedersi.',
    fix: 'Cambiare i collegamenti da http:// a https:// o spostare i file sul sito.',
  },
  viewport: {
    title: 'Pensato per il telefono',
    ok: 'La pagina si adatta allo schermo del telefono.',
    ko: 'La pagina non è impostata per gli schermi piccoli: da telefono si vede rimpicciolita.',
    why: 'Più di metà delle visite arriva da telefono e Google guarda prima la versione da telefono.',
    fix: 'Rendere il sito responsive, con il meta viewport «width=device-width».',
  },
  zoom: {
    title: 'Zoom da telefono',
    ok: 'Si può ingrandire con le dita.',
    ko: 'Lo zoom è bloccato: chi vede poco non riesce a ingrandire il testo.',
    why: 'È un problema di accessibilità e fa perdere visitatori.',
    fix: 'Togliere «user-scalable=no» e «maximum-scale» dal meta viewport.',
  },
  titolo: {
    title: 'Titolo per Google',
    ok: d => `Titolo presente (${n(d, 'len')} caratteri).`,
    ko: d => (n(d, 'len') ? `Il titolo ha ${n(d, 'len')} caratteri: l’ideale è tra 30 e 60.` : 'Manca il titolo della pagina.'),
    why: 'È la riga blu nei risultati di Google: decide se le persone cliccano.',
    fix: 'Scrivere un titolo con nome dell’attività, cosa fa e dove, tra 30 e 60 caratteri.',
  },
  descrizione: {
    title: 'Descrizione per Google',
    ok: 'C’è una descrizione della lunghezza giusta.',
    ko: d =>
      n(d, 'len') ? `La descrizione ha ${n(d, 'len')} caratteri: l’ideale è tra 120 e 160.` : 'Manca la descrizione che appare sotto il titolo su Google.',
    why: 'Senza, Google prende un pezzo di testo a caso dalla pagina.',
    fix: 'Scrivere una descrizione di 120–160 caratteri che dica cosa si trova e inviti a cliccare.',
  },
  h1: {
    title: 'Titolo principale della pagina',
    ok: 'C’è un solo titolo principale (H1).',
    ko: d => (n(d, 'n') ? `Ci sono ${n(d, 'n')} titoli principali (H1).` : 'Manca il titolo principale (H1).'),
    why: 'Il titolo principale dice a Google l’argomento della pagina.',
    fix: 'Lasciare un solo H1 per pagina, con le parole che cercano i clienti; gli altri titoli diventano H2.',
  },
  alt: {
    title: 'Descrizione delle immagini',
    ok: 'Tutte le immagini hanno una descrizione.',
    ko: d => `${n(d, 'missing')} immagini su ${n(d, 'total')} non hanno una descrizione (testo alternativo).`,
    why: 'Google non vede le immagini e chi usa un lettore di schermo non sa cosa mostrano.',
    fix: 'Scrivere per ogni immagine un testo alternativo breve che dica cosa si vede.',
  },
  lingua: {
    title: 'Lingua indicata',
    ok: 'La lingua della pagina è indicata.',
    ko: 'Non è indicata la lingua della pagina.',
    why: 'Google e i traduttori automatici devono indovinarla.',
    fix: 'Aggiungere lang="it" al tag html: una riga.',
  },
  dati_strutturati: {
    title: 'Scheda dell’attività per Google',
    ok: 'Ci sono i dati strutturati che descrivono l’attività.',
    ko: (_, s) => (s === 'warn' ? 'Ci sono dati strutturati, ma non descrivono l’attività.' : 'Mancano i dati strutturati che descrivono l’attività.'),
    why: 'Con indirizzo, orari e telefono in formato schema.org, Google li mostra meglio nei risultati.',
    fix: 'Aggiungere la scheda LocalBusiness (schema.org) con nome, indirizzo, orari e telefono.',
  },
  sitemap: {
    title: 'Mappa del sito',
    ok: 'C’è la mappa del sito (sitemap) per Google.',
    ko: 'Manca la mappa del sito (sitemap).',
    why: 'Google scopre le pagine più lentamente.',
    fix: 'Creare sitemap.xml (quasi tutti i CMS lo fanno da soli) e segnalarla in Google Search Console.',
  },
  indicizzazione: {
    title: 'Visibile su Google',
    ok: 'La pagina può comparire su Google.',
    ko: 'La pagina chiede a Google di non comparire nei risultati (noindex).',
    why: 'Il sito non si trova su Google. Spesso è un’impostazione dimenticata dopo la costruzione del sito.',
    fix: 'Togliere «noindex» (in WordPress: Impostazioni → Lettura) e chiedere a Google di indicizzare.',
  },
  social: {
    title: 'Anteprima su WhatsApp e social',
    ok: 'Quando qualcuno condivide il link compare un’anteprima con titolo e immagine.',
    ko: 'Quando si condivide il link su WhatsApp o Facebook l’anteprima è vuota o incompleta.',
    why: 'Un link con foto e titolo viene aperto molto di più.',
    fix: 'Aggiungere i tag og:title e og:image con un’immagine di 1200×630.',
  },
  risposta: {
    title: 'Tempo di risposta',
    ok: d => `Il server risponde in ${n(d, 'ms')} ms.`,
    ko: d => `Il server ha impiegato ${(n(d, 'ms') / 1000).toFixed(1).replace('.', ',')} secondi a rispondere.`,
    why: 'Chi aspetta troppo chiude la pagina prima di vederla.',
    fix: 'Usare una cache, un hosting più veloce o una versione statica del sito.',
  },
  peso: {
    title: 'Peso della pagina',
    ok: d => `Il codice della pagina pesa ${n(d, 'kb')} KB: leggero.`,
    ko: d => `Il codice della pagina pesa ${n(d, 'kb')} KB, prima ancora di immagini e video.`,
    why: 'Con la rete del telefono una pagina pesante arriva lenta.',
    fix: 'Togliere plugin e codice che non servono.',
  },
  compressione: {
    title: 'Compressione',
    ok: 'Il server comprime la pagina prima di inviarla.',
    ko: 'Il server non comprime la pagina.',
    why: 'Arriva più lenta, soprattutto con la rete del telefono.',
    fix: 'Attivare gzip o brotli sull’hosting.',
  },
  immagini_lazy: {
    title: 'Caricamento delle immagini',
    ok: 'Le immagini più in basso si caricano solo quando servono.',
    ko: d => `Le ${n(d, 'total')} immagini si caricano tutte subito, anche quelle che non si vedono.`,
    why: 'La prima parte della pagina compare più tardi.',
    fix: 'Aggiungere loading="lazy" alle immagini sotto la prima schermata.',
  },
  redirect_catena: {
    title: 'Reindirizzamenti',
    ok: 'Si arriva alla pagina senza giri.',
    ko: d => `Per arrivare alla pagina iniziale servono ${n(d, 'n')} reindirizzamenti di fila.`,
    why: 'Ogni passaggio fa perdere tempo prima di vedere la pagina.',
    fix: 'Far puntare l’indirizzo direttamente alla versione finale (con https e con o senza www).',
  },
  pagespeed: {
    title: 'Velocità misurata da Google',
    ok: d => `Google dà ${n(d, 'score')}/100 alla velocità da telefono.`,
    ko: d => `Google dà ${n(d, 'score')}/100 alla velocità da telefono${d.lcp ? `: il contenuto principale appare dopo ${d.lcp}` : ''}.`,
    why: 'Google usa questi numeri (Core Web Vitals) per decidere chi mostrare prima.',
    fix: 'Ottimizzare immagini (WebP, misure giuste), caratteri e script fino a superare 90.',
  },
  telefono_cliccabile: {
    title: 'Telefono o WhatsApp con un tocco',
    ok: 'Si può chiamare o scrivere su WhatsApp con un tocco.',
    ko: (_, s) => (s === 'warn' ? 'Il numero c’è ma non si tocca per chiamare.' : 'Non c’è un numero da chiamare o un link WhatsApp.'),
    why: 'Da telefono la maggior parte dei clienti vuole chiamare o scrivere subito.',
    fix: 'Mettere il numero come link «tel:» e un pulsante WhatsApp sempre visibile.',
  },
  scrivere: {
    title: 'Modulo o email',
    ok: 'C’è un modulo o un indirizzo email per scrivere.',
    ko: 'Nella pagina iniziale non c’è un modulo o un’email per scrivere.',
    why: 'Chi non vuole telefonare se ne va.',
    fix: 'Aggiungere un modulo di contatto (anche un modulo del CRM) o un link email.',
  },
  privacy: {
    title: 'Informativa privacy',
    ok: 'C’è il collegamento all’informativa privacy.',
    ko: 'Non c’è il collegamento all’informativa privacy.',
    why: 'Con un modulo di contatto o le statistiche è obbligatoria (GDPR).',
    fix: 'Pubblicare informativa privacy e cookie e collegarle dal piè di pagina.',
  },
  aggiornato: {
    title: 'Sito aggiornato',
    ok: d => `Il copyright riporta il ${n(d, 'year')}.`,
    ko: d => `Il copyright si ferma al ${n(d, 'year')}.`,
    why: 'Chi visita può pensare che il sito sia abbandonato.',
    fix: 'Aggiornare date, testi e foto, e mettere l’anno automatico.',
  },
  partita_iva: {
    title: 'Partita IVA',
    ok: 'La partita IVA è indicata.',
    ko: 'Non c’è la partita IVA nella pagina iniziale.',
    why: 'Chi ha la partita IVA deve indicarla sul sito.',
    fix: 'Aggiungerla a piè di pagina con i dati dell’attività.',
  },
  robots: {
    title: 'Permesso ai motori di ricerca',
    ok: 'Il file robots.txt lascia entrare Google.',
    ko: 'Il file robots.txt chiude tutto il sito ai motori di ricerca.',
    why: 'Google non legge le pagine e il sito sparisce dai risultati.',
    fix: 'Togliere «Disallow: /» da robots.txt.',
  },
  link_rotti: {
    title: 'Link rotti',
    ok: 'I link controllati funzionano.',
    ko: d =>
      n(d, 'n')
        ? `${n(d, 'n')} ${plural(n(d, 'n'), 'link interno porta', 'link interni portano')} a una pagina che non esiste${n(d, 'external') ? `, più ${n(d, 'external')} verso altri siti` : ''}.`
        : `${n(d, 'external')} ${plural(n(d, 'external'), 'link verso un altro sito non funziona', 'link verso altri siti non funzionano')}.`,
    why: 'Chi clicca trova un errore e Google pensa che il sito sia trascurato.',
    fix: 'Correggere o togliere i link elencati; per le pagine spostate, un reindirizzamento 301.',
  },
  titoli_doppi: {
    title: 'Titoli uguali su più pagine',
    ok: 'Ogni pagina ha un titolo diverso.',
    ko: 'Più pagine hanno lo stesso titolo.',
    why: 'Google non capisce quale pagina mostrare e le fa competere tra loro.',
    fix: 'Dare a ogni pagina un titolo suo, con l’argomento della pagina.',
  },
  descrizioni_doppie: {
    title: 'Descrizioni uguali su più pagine',
    ok: 'Ogni pagina ha una descrizione diversa.',
    ko: 'Più pagine hanno la stessa descrizione.',
    why: 'Nei risultati di Google le pagine sembrano tutte uguali.',
    fix: 'Scrivere una descrizione per ogni pagina importante.',
  },
  pagine_senza_h1: {
    title: 'Pagine senza titolo principale',
    ok: 'Tutte le pagine viste hanno un titolo principale (H1).',
    ko: d =>
      `${n(d, 'n')} ${plural(n(d, 'n'), 'pagina', 'pagine')} su ${n(d, 'total')} ${plural(n(d, 'n'), 'non ha', 'non hanno')} il titolo principale (H1)${pages(d)}.`,
    why: 'Google fatica a capire di cosa parlano.',
    fix: 'Aggiungere un H1 a ogni pagina.',
  },
  pagine_senza_descrizione: {
    title: 'Pagine senza titolo o descrizione',
    ok: 'Tutte le pagine viste hanno titolo e descrizione.',
    ko: d =>
      `${n(d, 'n')} ${plural(n(d, 'n'), 'pagina', 'pagine')} su ${n(d, 'total')} ${plural(n(d, 'n'), 'non ha', 'non hanno')} titolo o descrizione${pages(d)}.`,
    why: 'Google le mostra con testi presi a caso.',
    fix: 'Scrivere titolo e descrizione per ogni pagina.',
  },
  pagine_noindex: {
    title: 'Pagine nascoste a Google',
    ok: 'Nessuna pagina vista è nascosta a Google.',
    ko: d => `${n(d, 'n')} ${plural(n(d, 'n'), 'pagina chiede', 'pagine chiedono')} a Google di non comparire (noindex)${pages(d)}.`,
    why: 'Va bene per pagine di servizio; per le altre è un errore che le fa sparire.',
    fix: 'Controllare le pagine elencate e togliere «noindex» da quelle che devono trovarsi.',
  },
  pagine_lente: {
    title: 'Pagine lente',
    ok: 'Le pagine viste rispondono in meno di 2 secondi.',
    ko: d =>
      `${n(d, 'n')} ${plural(n(d, 'n'), 'pagina', 'pagine')} su ${n(d, 'total')} ${plural(n(d, 'n'), 'impiega', 'impiegano')} più di 2 secondi a rispondere${pages(d)}.`,
    why: 'Chi aspetta se ne va e Google le mostra meno.',
    fix: 'Usare una cache e alleggerire le pagine elencate.',
  },
  canonical: {
    title: 'Pagina principale indicata (canonical)',
    ok: 'Le pagine indicano bene la loro versione principale.',
    ko: d => `${n(d, 'n')} ${plural(n(d, 'n'), 'pagina dice', 'pagine dicono')} a Google che la versione principale sta su un altro sito${pages(d)}.`,
    why: 'Google può mostrare l’altro sito al posto di questo.',
    fix: 'Correggere il link rel="canonical" perché punti alla pagina stessa.',
  },
}

/** The sentence for a check as it came out. */
export function checkLine(c: Pick<SeoCheck, 'id' | 'status' | 'data'>): { title: string; text: string; why: string; fix: string } {
  const t = CHECK_TEXT[c.id]
  if (!t) return { title: c.id, text: '', why: '', fix: '' }
  const pick = c.status === 'ok' ? t.ok : t.ko
  const text = typeof pick === 'function' ? pick(c.data, c.status) : pick
  return { title: t.title, text, why: t.why, fix: t.fix }
}

export const SEO_ERROR_TEXT: Record<string, string> = {
  url_non_valido: 'L’indirizzo non sembra valido. Scrivilo come www.esempio.it.',
  bloccato: 'Questo indirizzo non si può analizzare.',
  social: 'È una pagina social, non un sito: non c’è niente da analizzare.',
  irraggiungibile: 'Il sito non risponde. Controlla l’indirizzo o riprova più tardi.',
  timeout: 'Il sito ha impiegato troppo a rispondere.',
  certificato: 'Il certificato di sicurezza del sito non è valido: i browser mostrano un avviso.',
  troppi_redirect: 'Il sito rimanda da una pagina all’altra senza fermarsi.',
  errore_http: 'Il sito risponde con un errore.',
  non_html: 'L’indirizzo non porta a una pagina web.',
}

/** The words for the score, the same on the page and in the PDF. */
export function scoreWord(n: number): string {
  if (n >= 90) return 'Ottimo'
  if (n >= 75) return 'Buono'
  if (n >= 50) return 'Da migliorare'
  return 'Da sistemare'
}

export const STATUS_WORD: Record<CheckStatus, string> = { ok: 'A posto', warn: 'Da migliorare', ko: 'Da sistemare' }
