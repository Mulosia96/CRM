import type { EmailContent } from './blocks'

/** The service email of the double opt-in (design 2026-11-02 §5.2): the only one sent without consent. */
export function confirmSubscriptionEmail(opts: { list: string; business: string; url: string }): EmailContent {
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return {
    subject: `Conferma l’iscrizione a ${opts.list}`,
    blocks: [
      { id: 'logo', type: 'logo' },
      { id: 'title', type: 'heading', text: 'Conferma l’iscrizione', align: 'left' },
      {
        id: 'what',
        type: 'text',
        html: `<p>Hai chiesto di ricevere le email di ${esc(opts.business)} (lista «${esc(opts.list)}»). Per confermare, premi il pulsante.</p>`,
        align: 'left',
      },
      { id: 'go', type: 'button', label: 'Conferma l’iscrizione', href: opts.url, align: 'left' },
      { id: 'not-you', type: 'text', html: '<p>Se non sei stato tu, ignora questa email: senza conferma non riceverai niente.</p>', align: 'left' },
    ],
  }
}

/** Alert to Simone when the sends of a business are suspended for spam reports (Task 10). */
export function suspensionAlertEmail(opts: { business: string; complaints: number; sent: number }): EmailContent {
  return {
    subject: `Invii sospesi per ${opts.business}`,
    blocks: [
      { id: 'title', type: 'heading', text: `Invii sospesi per ${opts.business}`, align: 'left' },
      {
        id: 'what',
        type: 'text',
        html: `<p>Negli ultimi 30 giorni ${opts.complaints} persone hanno segnalato come spam le email di questa attività, su ${opts.sent} inviate. Le email promozionali sono ferme finché non le riattivi (docs/email-invio.md).</p>`,
        align: 'left',
      },
    ],
  }
}

/** A notice of the CRM also by email (the "tell a colleague" step, newsletter issues to approve). */
export function colleagueNoticeEmail(opts: { title: string; body?: string; url?: string }): EmailContent {
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return {
    subject: opts.title,
    blocks: [
      { id: 'title', type: 'heading', text: opts.title, align: 'left' },
      ...(opts.body ? [{ id: 'what', type: 'text' as const, html: `<p>${esc(opts.body)}</p>`, align: 'left' as const }] : []),
      ...(opts.url ? [{ id: 'go', type: 'button' as const, label: 'Apri nel CRM', href: opts.url, align: 'left' as const }] : []),
      { id: 'why', type: 'text', html: '<p>Ricevi questa email perché sei tra le persone da avvisare nel CRM.</p>', align: 'left' },
    ],
  }
}
