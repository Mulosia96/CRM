/** The guide of the CRM (plan tappa 8, Task 11): one page for each part, read from docs/. */
export const GUIDE_PAGES = [
  { slug: 'primi-passi', file: 'guida/primi-passi.md', title: 'Primi passi', summary: 'Entrare, preparare l’attività, invitare chi lavora con te.' },
  { slug: 'contatti', file: 'guida/contatti.md', title: 'Contatti e aziende', summary: 'Schede, storia, campi personalizzati, etichette, doppioni.' },
  { slug: 'fasi', file: 'guida/fasi.md', title: 'Fasi del lead', summary: 'Il percorso da Lead a Cliente fedele, e i passaggi automatici.' },
  { slug: 'segmenti', file: 'guida/segmenti.md', title: 'Segmenti', summary: 'Gruppi di persone che si aggiornano da soli.' },
  { slug: 'import-export', file: 'guida/import-export.md', title: 'Import ed export', summary: 'Portare dentro un file Excel e scaricare i tuoi dati.' },
  { slug: 'prodotti', file: 'guida/prodotti.md', title: 'Prodotti', summary: 'Quello che vendi, con prezzi, foto, listini e import da Excel.' },
  { slug: 'attivita', file: 'guida/attivita.md', title: 'Attività del team', summary: 'Cose da fare, assegnate ai colleghi, con scadenze e avvisi.' },
  { slug: 'fedelta', file: 'guida/fedelta.md', title: 'Fedeltà', summary: 'Punti, premi, tessere e la cassa.' },
  { slug: 'email', file: 'guida/email.md', title: 'Email e campagne', summary: 'Mailing list, campagne, consenso e disiscrizioni.' },
  { slug: 'moduli', file: 'guida/moduli.md', title: 'Moduli', summary: 'Campi, consensi, cosa succede dopo l’invio, anti-spam.' },
  { slug: 'landing', file: 'guida/landing.md', title: 'Landing page', summary: 'Pagine con un modulo, da pubblicare con un link o un QR code.' },
  { slug: 'seo', file: 'guida/seo.md', title: 'Analisi SEO', summary: 'Il punteggio di un sito, i problemi in ordine, ogni mese e in PDF per il cliente.' },
  { slug: 'social', file: 'guida/social.md', title: 'Social', summary: 'I post nel calendario, il promemoria all’ora giusta e “Segna pubblicato”.' },
  { slug: 'farsi-trovare', file: 'guida/farsi-trovare.md', title: 'Farsi trovare', summary: 'Richieste dall’analisi del sito, studio di mercato, post settimanali e passaparola.' },
  { slug: 'automazioni', file: 'automazioni.md', title: 'Automazioni', summary: 'Email che partono da sole al momento giusto.' },
  { slug: 'eventi', file: 'guida/eventi.md', title: 'Eventi e ricorrenze', summary: 'Fiere, serate, promozioni e il calendario.' },
  { slug: 'vendite', file: 'vendite.md', title: 'Trattative, preventivi e promemoria', summary: 'Seguire una vendita dal primo contatto al preventivo.' },
  { slug: 'contratti', file: 'guida/contratti.md', title: 'Contratti', summary: 'Scadenze, rinnovi, disdette e gli avvisi prima della fine.' },
  { slug: 'assistente', file: 'guida/assistente.md', title: 'Assistente IA', summary: 'Bozze di email, dati in ordine, report a parole e gruppi proposti.' },
  { slug: 'report', file: 'report.md', title: 'Report e dashboard', summary: 'Domande ai tuoi dati, grafici e dashboard.' },
  { slug: 'utenti-ruoli', file: 'guida/utenti-ruoli.md', title: 'Utenti e ruoli', summary: 'Chi lavora nel CRM e cosa può fare.' },
  { slug: 'abbonamento', file: 'guida/abbonamento.md', title: 'Abbonamento', summary: 'Piani, limiti, pagamenti, sola lettura e disdetta.' },
  { slug: 'privacy', file: 'guida/privacy.md', title: 'Privacy', summary: 'Consensi, richieste delle persone, cancellazioni.' },
] as const

export type GuideSlug = (typeof GUIDE_PAGES)[number]['slug']

export const guideHref = (slug: GuideSlug, anchor?: string) => `/guida/${slug}${anchor ? `#${anchor}` : ''}`
