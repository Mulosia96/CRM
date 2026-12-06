import 'server-only'
import { and, asc, desc, eq, gte, isNotNull } from 'drizzle-orm'
import type { Tx } from '@/db/client'
import { accounts, events, forms, mailingLists, type FormActions, type FormItem } from '@/db/schema'
import { romeDay } from '@/lib/rome-time'
import type { LandingContent, PageBlock, Section } from './blocks'

// The five ready templates (tappa 13, Task 4). Each one makes its own form, already set up for its job; the business
// only adds the link to its privacy notice before publishing (a form without it is never put online).

export type ReadyTemplateKey = 'contatti' | 'newsletter' | 'evento' | 'preventivo' | 'promo'

export type ReadyTemplate = {
  key: ReadyTemplateKey
  name: string
  description: string
  build: (tx: Tx, accountId: string, pageName: string) => Promise<LandingContent>
}

let n = 0
const id = (p: string) => `${p}${Date.now().toString(36)}${(n++).toString(36)}`
const heading = (text: string, level: '1' | '2' = '1', align: 'left' | 'center' = 'center'): PageBlock => ({ id: id('h'), type: 'heading', text, level, align })
const text = (html: string, align: 'left' | 'center' = 'center'): PageBlock => ({ id: id('t'), type: 'text', html, align })
const button = (label: string, href = '#modulo'): PageBlock => ({ id: id('b'), type: 'button', label, href, align: 'center' })
const section = (background: Section['background'], ...columns: PageBlock[][]): Section => ({ id: id('s'), background, columns })
const footer = (): Section => section('light', [{ id: id('f'), type: 'footer', text: '' }])
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z')

const item = (key: FormItem['key'], label: string, required = false): FormItem => ({ key, label, required })

async function makeForm(
  tx: Tx,
  accountId: string,
  f: {
    name: string
    items: FormItem[]
    actions?: FormActions
    consentText?: string
    requireConsentEmail?: boolean
    listId?: string | null
    successMessage: string
  },
): Promise<string> {
  // The privacy link of the business, when another form already has it.
  const [prev] = await tx
    .select({ url: forms.privacyUrl })
    .from(forms)
    .where(and(eq(forms.accountId, accountId), isNotNull(forms.privacyUrl)))
    .orderBy(desc(forms.createdAt))
    .limit(1)
  const [row] = await tx
    .insert(forms)
    .values({
      accountId,
      name: f.name,
      items: f.items,
      actions: f.actions ?? {},
      consentText: f.consentText ?? null,
      requireConsentEmail: f.requireConsentEmail ?? false,
      listId: f.listId ?? null,
      privacyUrl: prev?.url ?? null,
      successMessage: f.successMessage,
    })
    .returning({ id: forms.id })
  return row.id
}

const formBlock = (formId: string, label: string): PageBlock => ({ id: id('m'), type: 'form', formId, button: label })

const content = (pageName: string, description: string, sections: Section[]): LandingContent => ({
  sections: [...sections, footer()],
  primaryColor: null,
  meta: { title: pageName, description, noindex: false },
})

const PROMO_CONSENT = 'Acconsento a ricevere email con offerte e novità.'

export const READY_TEMPLATES: ReadyTemplate[] = [
  {
    key: 'contatti',
    name: 'Raccolta contatti',
    description: 'Chi scrive arriva tra i contatti e un collega lo richiama.',
    build: async (tx, accountId, pageName) => {
      const form = await makeForm(tx, accountId, {
        name: `Contatti: ${pageName}`,
        items: [item('name', 'Nome e cognome', true), item('email', 'Email', true), item('phone', 'Telefono'), item('message', 'Come possiamo aiutarti?')],
        actions: { task: { title: 'Richiamare {{nome}}', assignedUserId: null, inDays: 1 } },
        consentText: PROMO_CONSENT,
        successMessage: 'Grazie! Ti ricontatteremo presto.',
      })
      return content(pageName, 'Scrivici: ti rispondiamo in giornata.', [
        section('brand', [heading(pageName), text('<p>Scrivici: ti rispondiamo in giornata.</p>'), button('Scrivici')]),
        section(
          'light',
          [heading('Perché sceglierci', '2', 'left'), text('<p>Racconta in poche righe cosa rende speciale la tua attività.</p>', 'left')],
          [formBlock(form, 'Invia')],
        ),
      ])
    },
  },
  {
    key: 'newsletter',
    name: 'Iscrizione alla newsletter',
    description: 'Chi si iscrive conferma dall’email e entra nella lista.',
    build: async (tx, accountId, pageName) => {
      const [acc] = await tx.select({ modules: accounts.modules }).from(accounts).where(eq(accounts.id, accountId))
      const [list] = acc?.modules?.campaigns
        ? await tx.select({ id: mailingLists.id }).from(mailingLists).where(eq(mailingLists.accountId, accountId)).orderBy(asc(mailingLists.createdAt)).limit(1)
        : []
      const form = await makeForm(tx, accountId, {
        name: `Newsletter: ${pageName}`,
        items: [item('first_name', 'Nome'), item('email', 'Email', true)],
        consentText: 'Voglio ricevere la newsletter con offerte e novità.',
        requireConsentEmail: true,
        listId: list?.id ?? null,
        successMessage: 'Grazie! Controlla la tua email per confermare l’iscrizione.',
      })
      return content(pageName, 'Offerte, novità e consigli, una volta al mese.', [
        section('brand', [
          heading(pageName),
          text('<p>Offerte, novità e consigli, una volta al mese. Ti cancelli quando vuoi.</p>'),
          formBlock(form, 'Iscrivimi'),
        ]),
      ])
    },
  },
  {
    key: 'evento',
    name: 'Iscrizione a un evento',
    description: 'Collegata a un evento del CRM: chi si iscrive diventa “Iscritto”.',
    build: async (tx, accountId, pageName) => {
      const [next] = await tx
        .select({ id: events.id, name: events.name, startsOn: events.startsOn })
        .from(events)
        .where(and(eq(events.accountId, accountId), gte(events.startsOn, romeDay(new Date()))))
        .orderBy(asc(events.startsOn))
        .limit(1)
      const form = await makeForm(tx, accountId, {
        name: `Iscrizione: ${pageName}`,
        items: [item('first_name', 'Nome', true), item('last_name', 'Cognome', true), item('email', 'Email', true), item('phone', 'Telefono')],
        actions: next ? { eventId: next.id } : {},
        consentText: PROMO_CONSENT,
        successMessage: 'Sei iscritto! Ti aspettiamo.',
      })
      const until = next ? `${next.startsOn}T08:00:00Z` : inDays(14)
      return content(pageName, 'Iscriviti: i posti sono limitati.', [
        section('dark', [
          heading(next?.name ?? pageName),
          text('<p>Data, luogo e programma: scrivili qui.</p>'),
          { id: id('c'), type: 'countdown', until, label: 'Mancano', ended: 'L’evento è iniziato' },
        ]),
        section('light', [heading('Iscriviti', '2'), formBlock(form, 'Mi iscrivo')]),
      ])
    },
  },
  {
    key: 'preventivo',
    name: 'Richiesta di preventivo',
    description: 'Ogni richiesta apre una trattativa (se le vendite sono accese) e un’attività.',
    build: async (tx, accountId, pageName) => {
      const form = await makeForm(tx, accountId, {
        name: `Preventivo: ${pageName}`,
        items: [
          item('name', 'Nome e cognome', true),
          item('company', 'Azienda'),
          item('email', 'Email', true),
          item('phone', 'Telefono'),
          item('message', 'Di cosa hai bisogno?', true),
        ],
        actions: { stage: 'opportunity', createDeal: true, task: { title: 'Preparare il preventivo per {{nome}}', assignedUserId: null, inDays: 2 } },
        successMessage: 'Grazie! Ti mandiamo il preventivo entro due giorni lavorativi.',
      })
      return content(pageName, 'Raccontaci cosa ti serve: il preventivo è gratuito.', [
        section('brand', [
          heading(pageName),
          text('<p>Raccontaci cosa ti serve: il preventivo è gratuito e senza impegno.</p>'),
          button('Chiedi il preventivo'),
        ]),
        section(
          'light',
          [{ id: id('r'), type: 'reviews', items: [{ name: 'Una cliente', text: 'Scrivi qui una recensione vera di un cliente.', stars: 5 }] }],
          [formBlock(form, 'Chiedi il preventivo')],
        ),
      ])
    },
  },
  {
    key: 'promo',
    name: 'Promozione con conto alla rovescia',
    description: 'Un’offerta a tempo: il conto alla rovescia mostra quanto manca.',
    build: async (tx, accountId, pageName) => {
      const form = await makeForm(tx, accountId, {
        name: `Promo: ${pageName}`,
        items: [item('first_name', 'Nome', true), item('email', 'Email', true)],
        consentText: PROMO_CONSENT,
        successMessage: 'Fatto! Ti abbiamo scritto con il codice dell’offerta.',
      })
      return content(pageName, 'Un’offerta a tempo: approfittane finché dura.', [
        section('brand', [
          heading(pageName),
          text('<p>Scrivi qui l’offerta: cosa, quanto costa, fino a quando.</p>'),
          { id: id('c'), type: 'countdown', until: inDays(7), label: 'L’offerta finisce tra', ended: 'L’offerta è finita' },
          button('Voglio l’offerta'),
        ]),
        section('light', [formBlock(form, 'Voglio l’offerta')]),
      ])
    },
  },
]

export const readyTemplate = (key: string) => READY_TEMPLATES.find(t => t.key === key) ?? null
