import type { CampaignKind } from '@/db/schema'
import type { Occasion } from '@/features/email/templates-copy'

// Nuova campagna in 5 passi (plan tappa 11, Task 1): what a campaign is for. Pure: used by the steps and the list.

export const CAMPAIGN_KINDS: CampaignKind[] = ['promo', 'newsletter', 'event', 'greetings', 'other']

export const CAMPAIGN_KIND_INFO: Record<CampaignKind, { label: string; example: string; occasion: Occasion | null }> = {
  promo: { label: 'Promozione', example: 'Uno sconto, un prodotto nuovo, i saldi: “Questo weekend il 20% su tutto”.', occasion: 'promozione' },
  newsletter: {
    label: 'Newsletter',
    example: 'Le novità del mese, un consiglio, una storia dell’attività. Un’uscita sola: per quella che esce da sola ogni settimana usa le automazioni.',
    occasion: 'newsletter',
  },
  event: { label: 'Invito a un evento', example: 'Una serata, una fiera, un’inaugurazione: chi la riceve può iscriversi.', occasion: 'evento' },
  greetings: { label: 'Auguri', example: 'Natale, Pasqua, l’anniversario dell’attività: un pensiero ai tuoi clienti.', occasion: 'auguri' },
  other: { label: 'Altro', example: 'Un avviso, un cambio d’orario, un ringraziamento.', occasion: null },
}

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']

/** A name to start from ("Promozione di dicembre"), in Rome time. */
export function suggestedName(kind: CampaignKind, now = new Date(), eventName?: string | null): string {
  const month = MONTHS[Number(new Intl.DateTimeFormat('en', { month: 'numeric', timeZone: 'Europe/Rome' }).format(now)) - 1]
  if (kind === 'event' && eventName) return `Invito: ${eventName}`
  if (kind === 'other') return `Campagna di ${month}`
  return `${CAMPAIGN_KIND_INFO[kind].label} di ${month}`
}

export const isCampaignKind = (v: unknown): v is CampaignKind => typeof v === 'string' && (CAMPAIGN_KINDS as string[]).includes(v)
