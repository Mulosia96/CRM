import { templateBlocks, type AutomationTemplate } from '@/features/automations/templates'
import type { EmailContent } from '@/features/email/blocks'

// Farsi trovare (tappa 17): the fixed texts of the link with the free analysis of the site. Written by hand, never by AI.

/** Custom fields of the contact filled by the site (it sends them by key, so the keys never change). */
export const LEAD_FIELDS = [
  { key: 'punteggio_sito', label: 'Punteggio sito', type: 'number' },
  { key: 'punteggio_presenza', label: 'Punteggio social e Google', type: 'number' },
  { key: 'problemi_principali', label: 'Problemi principali', type: 'text' },
  { key: 'codice_passaparola', label: 'Codice passaparola', type: 'text' },
  { key: 'provenienza', label: 'Da dove arriva', type: 'text' },
] as const satisfies readonly { key: string; label: string; type: 'text' | 'number' }[]

export const LEAD_TAG = 'Richiesta bozza'
export const FORM_NAME = 'Bozza gratis dall’analisi'
export const SUCCESS_MESSAGE = 'Grazie! Ti mando la bozza gratuita entro due giorni lavorativi.'

export function consentText(): string {
  return 'Voglio ricevere ogni tanto consigli e offerte per far crescere la mia attività online. Posso dire basta in ogni momento.'
}

const THANK_YOU_EMAIL = {
  key: 'grazie',
  name: 'Grazie per la richiesta',
  subject: 'Ho ricevuto la tua richiesta, {{nome|ciao}}',
  heading: 'Grazie, {{nome|ciao}}!',
  paragraphs: [
    'Ho ricevuto la richiesta della bozza gratuita. Entro due giorni lavorativi ti mando una proposta su misura, partendo dai risultati della tua analisi.',
    'Non devi fare niente: se vuoi aggiungere qualcosa (foto, idee, siti che ti piacciono) rispondi pure a questa email.',
  ],
}

/** The service email sent at once to who asks for the draft (also without the consent to promotions). */
export const THANK_YOU: EmailContent = { subject: THANK_YOU_EMAIL.subject, blocks: templateBlocks(THANK_YOU_EMAIL) }

/** Four tips in four weeks, only to who said yes to promotions. Created switched off: the owner reads and turns it on. */
export const ANALYSIS_TEMPLATE = {
  key: 'consigli_analisi',
  name: 'Consigli dopo l’analisi',
  description: 'Chi chiede la bozza dal sito riceve un consiglio a settimana per un mese.',
  kind: 'sequence',
  needs: null,
  trigger: { type: 'manual' },
  reentry: 'never',
  emails: [
    {
      key: 'e1',
      name: 'Consiglio 1: la scheda Google',
      subject: 'Il primo posto dove ti cercano i clienti',
      heading: 'Parti dalla scheda Google',
      paragraphs: [
        'Prima ancora del sito, molti clienti vedono la tua scheda su Google Maps. Controlla che orari, telefono e link al sito siano giusti.',
        'Aggiungi almeno cinque foto recenti: le schede con le foto ricevono molte più richieste di indicazioni.',
      ],
    },
    {
      key: 'e2',
      name: 'Consiglio 2: le recensioni',
      subject: 'Come avere più recensioni senza chiederle male',
      heading: 'Le recensioni contano',
      paragraphs: [
        'Chiedi la recensione subito dopo un lavoro riuscito, con un link diretto: basta un QR al banco o una riga in fondo alla fattura.',
        'Rispondi sempre, anche alle recensioni negative: chi legge guarda soprattutto come rispondi.',
      ],
    },
    {
      key: 'e3',
      name: 'Consiglio 3: il sito dal telefono',
      subject: 'Il tuo sito dal telefono di un cliente',
      heading: 'Prova il sito dal telefono',
      paragraphs: [
        'Più di metà delle visite arriva dal telefono. Apri il tuo sito e prova a trovare in 5 secondi il numero e l’indirizzo.',
        'Se ci metti di più, i tuoi clienti fanno lo stesso: e spesso vanno dal concorrente.',
      ],
    },
    {
      key: 'e4',
      name: 'Consiglio 4: la bozza',
      subject: 'Vuoi che ci pensi io?',
      heading: 'Ti preparo tutto io',
      paragraphs: [
        'Se non hai tempo per seguire questi consigli, posso occuparmene io: sito, scheda Google e social, con un prezzo chiaro e senza sorprese.',
        'Rispondi a questa email e ne parliamo.',
      ],
      button: 'Guarda i servizi',
    },
  ],
  steps: [
    { id: 'wait0', type: 'wait', days: 3 },
    { id: 'mail1', type: 'email', emailId: 'e1' },
    { id: 'wait1', type: 'wait', days: 7 },
    { id: 'mail2', type: 'email', emailId: 'e2' },
    { id: 'wait2', type: 'wait', days: 7 },
    { id: 'mail3', type: 'email', emailId: 'e3' },
    { id: 'wait3', type: 'wait', days: 7 },
    { id: 'mail4', type: 'email', emailId: 'e4' },
  ],
} satisfies AutomationTemplate
