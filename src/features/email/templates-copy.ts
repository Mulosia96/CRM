/** Words of the ready-made templates, per kind of business and occasion (design 2026-11-02 §5.1). */
export type TemplateKind = 'negozio' | 'ristorazione' | 'studio' | 'b2b'
export type Occasion = 'benvenuto' | 'promozione' | 'newsletter' | 'evento' | 'auguri' | 'premio'
export type TemplateCopy = { subject: string; heading: string; paragraphs: string[]; button: string }

export const OCCASION_LABEL: Record<Occasion, string> = {
  benvenuto: 'Benvenuto',
  promozione: 'Promozione',
  newsletter: 'Newsletter',
  evento: 'Evento',
  auguri: 'Auguri',
  premio: 'Premio sbloccato',
}

export const KIND_LABEL: Record<TemplateKind, string> = {
  negozio: 'Negozio',
  ristorazione: 'Ristorazione',
  studio: 'Studio',
  b2b: 'Azienda che vende ad aziende',
}

export const COPY: Record<TemplateKind, Record<Occasion, TemplateCopy>> = {
  negozio: {
    benvenuto: {
      subject: 'Benvenuto da {{attivita}}',
      heading: 'Ciao {{nome}}, benvenuto!',
      paragraphs: [
        'Grazie per esserti iscritto. Ti scriveremo per le novità in negozio e le offerte riservate a chi ci segue.',
        'Passa a trovarci: ti aspettiamo.',
      ],
      button: 'Scopri il negozio',
    },
    promozione: {
      subject: 'Solo per te, {{nome|cliente}}: le offerte della settimana',
      heading: 'Le offerte della settimana',
      paragraphs: ['Abbiamo preparato una selezione di prodotti a prezzo speciale, per pochi giorni.', 'Vieni in negozio o scrivici per prenotare.'],
      button: 'Vedi le offerte',
    },
    newsletter: {
      subject: 'Le novità di {{attivita}}',
      heading: 'Cosa c’è di nuovo',
      paragraphs: [
        'Ecco gli ultimi arrivi e i consigli del mese.',
        'Scrivi qui le tue novità: un prodotto nuovo, un evento in negozio, un consiglio per i clienti.',
      ],
      button: 'Leggi tutto',
    },
    evento: {
      subject: 'Ti aspettiamo in negozio',
      heading: 'Un evento in negozio',
      paragraphs: ['Scrivi qui cosa succede, il giorno e l’orario.', 'Porta chi vuoi: più siamo, meglio è.'],
      button: 'Ci sarò',
    },
    auguri: {
      subject: 'Tanti auguri, {{nome|cliente}}!',
      heading: 'Tanti auguri!',
      paragraphs: ['Oggi è un giorno speciale e vogliamo festeggiarlo con te.', 'Passa in negozio: c’è un pensiero per te.'],
      button: 'Passa a trovarci',
    },
    premio: {
      subject: '{{nome|Ciao}}, hai sbloccato un premio',
      heading: 'Hai sbloccato un premio!',
      paragraphs: ['Con i tuoi {{punti}} punti puoi ritirare {{premio|un premio}}.', 'Chiedilo alla cassa alla prossima visita.'],
      button: 'Scopri i premi',
    },
  },
  ristorazione: {
    benvenuto: {
      subject: 'Benvenuto da {{attivita}}',
      heading: 'Ciao {{nome}}, benvenuto a tavola!',
      paragraphs: [
        'Grazie per esserti iscritto. Ti scriveremo per i piatti del giorno, le serate speciali e le offerte per chi ci segue.',
        'Ti aspettiamo presto.',
      ],
      button: 'Prenota un tavolo',
    },
    promozione: {
      subject: 'Questa settimana da {{attivita}}',
      heading: 'La proposta della settimana',
      paragraphs: ['Scrivi qui il piatto o il menu in offerta, e fino a quando vale.', 'Prenota per non restare senza posto.'],
      button: 'Prenota un tavolo',
    },
    newsletter: {
      subject: 'Le novità della cucina di {{attivita}}',
      heading: 'Cosa bolle in pentola',
      paragraphs: ['I piatti nuovi del menu, i prodotti di stagione e le serate in arrivo.', 'Scrivi qui le tue novità.'],
      button: 'Guarda il menu',
    },
    evento: {
      subject: 'Una serata speciale da {{attivita}}',
      heading: 'Una serata speciale',
      paragraphs: ['Scrivi qui il programma, il giorno e l’orario.', 'I posti sono limitati: prenota per tempo.'],
      button: 'Prenota il posto',
    },
    auguri: {
      subject: 'Tanti auguri, {{nome|cliente}}!',
      heading: 'Buon compleanno!',
      paragraphs: ['Festeggia con noi: il dolce lo offriamo noi.', 'Prenota quando vuoi questo mese.'],
      button: 'Prenota il tuo tavolo',
    },
    premio: {
      subject: '{{nome|Ciao}}, il tuo premio ti aspetta',
      heading: 'Hai sbloccato un premio!',
      paragraphs: ['Con i tuoi {{punti}} punti puoi avere {{premio|un premio}}.', 'Chiedilo alla prossima visita.'],
      button: 'Scopri i premi',
    },
  },
  studio: {
    benvenuto: {
      subject: 'Benvenuto da {{attivita}}',
      heading: 'Ciao {{nome}}, benvenuto',
      paragraphs: [
        'Grazie per esserti iscritto. Ti scriveremo per consigli utili, novità dello studio e promemoria importanti.',
        'Per qualsiasi domanda rispondi pure a questa email.',
      ],
      button: 'Prenota un appuntamento',
    },
    promozione: {
      subject: 'Una proposta per te, {{nome|cliente}}',
      heading: 'Una proposta per te',
      paragraphs: ['Scrivi qui il servizio in promozione e fino a quando vale.', 'Prenota il tuo appuntamento: i posti sono limitati.'],
      button: 'Prenota un appuntamento',
    },
    newsletter: {
      subject: 'I consigli di {{attivita}}',
      heading: 'I consigli del mese',
      paragraphs: ['Scrivi qui un consiglio utile per i tuoi clienti e le novità dello studio.', 'Se vuoi approfondire, siamo a disposizione.'],
      button: 'Leggi di più',
    },
    evento: {
      subject: 'Un incontro aperto da {{attivita}}',
      heading: 'Un incontro aperto',
      paragraphs: ['Scrivi qui l’argomento, il giorno e il luogo.', 'La partecipazione è gratuita, con prenotazione.'],
      button: 'Prenota il posto',
    },
    auguri: {
      subject: 'Tanti auguri, {{nome|cliente}}!',
      heading: 'Tanti auguri!',
      paragraphs: ['Ti auguriamo una giornata serena.', 'Per il tuo compleanno c’è un pensiero per te alla prossima visita.'],
      button: 'Prenota un appuntamento',
    },
    premio: {
      subject: '{{nome|Ciao}}, hai sbloccato un premio',
      heading: 'Hai sbloccato un premio!',
      paragraphs: ['Con i tuoi {{punti}} punti puoi avere {{premio|un premio}}.', 'Lo trovi al prossimo appuntamento.'],
      button: 'Scopri i premi',
    },
  },
  b2b: {
    benvenuto: {
      subject: 'Benvenuti da {{attivita}}',
      heading: 'Benvenuti',
      paragraphs: [
        'Grazie per l’iscrizione. Riceverete aggiornamenti sui nostri prodotti e servizi, offerte per le aziende e novità del settore.',
        'Per qualsiasi richiesta rispondete pure a questa email.',
      ],
      button: 'Scopri i nostri servizi',
    },
    promozione: {
      subject: 'Un’offerta riservata alle aziende',
      heading: 'Un’offerta riservata',
      paragraphs: ['Scrivi qui il prodotto o il servizio in offerta, le condizioni e la scadenza.', 'Chiedeteci un preventivo senza impegno.'],
      button: 'Chiedi un preventivo',
    },
    newsletter: {
      subject: 'Le novità di {{attivita}}',
      heading: 'Le novità del mese',
      paragraphs: ['Scrivi qui le novità: un prodotto, un cliente soddisfatto, un cambiamento di normativa utile per i tuoi clienti.'],
      button: 'Leggi tutto',
    },
    evento: {
      subject: 'Vi aspettiamo in fiera',
      heading: 'Vi aspettiamo',
      paragraphs: ['Scrivi qui dove e quando: fiera, presentazione o giornata aperta.', 'Fissate un incontro con noi per non fare code.'],
      button: 'Fissa un incontro',
    },
    auguri: {
      subject: 'Auguri da {{attivita}}',
      heading: 'Buone feste',
      paragraphs: ['Grazie per la fiducia di quest’anno: è un piacere lavorare con voi.', 'Ci vediamo al rientro.'],
      button: 'Visita il sito',
    },
    premio: {
      subject: 'Un vantaggio per voi',
      heading: 'Un vantaggio riservato',
      paragraphs: ['Con i vostri {{punti}} punti potete avere {{premio|un vantaggio riservato}}.', 'Chiedetelo al prossimo ordine.'],
      button: 'Scopri i vantaggi',
    },
  },
}
