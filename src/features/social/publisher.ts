import type { SocialChannel, SocialPostStats } from '@/db/schema/social'

// Ready for step 2 (tappa 16, Task 6, choice 8A): publishing directly on Facebook, Instagram and LinkedIn will be a
// `SocialPublisher` per channel. Posts, calendar and reminder do not change: they call the publisher of the channel,
// which today is the one "by hand" (the CRM reminds, the person publishes and marks it). Step 2 adds the Meta and
// LinkedIn publishers, with the tokens of the connected accounts kept encrypted in a table `social_accounts`.

export type PublishRequest = {
  postId: string
  channel: SocialChannel
  text: string
  /** Short signed links of the photos or of the video, in order. */
  media: { url: string; contentType: string }[]
  link: string | null
}

export type PublishResult = { kind: 'published'; url: string | null; externalId: string | null } | { kind: 'by_hand' } | { kind: 'failed'; reason: string }

export interface SocialPublisher {
  readonly channel: SocialChannel | 'any'
  /** Whether the account has this channel connected and allowed to publish. */
  ready(accountId: string): Promise<boolean>
  publish(accountId: string, req: PublishRequest): Promise<PublishResult>
  /** The numbers of a published post, when the channel gives them; null by hand. */
  stats(accountId: string, externalId: string): Promise<SocialPostStats | null>
}

/** Today's only publisher: nothing is sent anywhere; the reminder and "Segna pubblicato" do the rest. */
export const byHandPublisher: SocialPublisher = {
  channel: 'any',
  ready: async () => true,
  publish: async () => ({ kind: 'by_hand' }),
  stats: async () => null,
}

/** The channels of step 2, switched off, with what each one needs (shown in Impostazioni → Social). */
export const FUTURE_CHANNELS: { channel: SocialChannel; needs: string }[] = [
  {
    channel: 'facebook',
    needs: 'Un’app Meta verificata, il dominio del CRM con l’informativa privacy pubblica e la pagina Facebook dell’attività. Meta approva in 2–6 settimane.',
  },
  {
    channel: 'instagram',
    needs: 'La stessa app Meta di Facebook e un account Instagram Business (o Creator) collegato alla pagina Facebook.',
  },
  {
    channel: 'linkedin',
    needs: 'L’accesso alla Community Management API di LinkedIn per la pagina aziendale: LinkedIn lo concede dopo una richiesta, di solito in qualche settimana.',
  },
  { channel: 'tiktok', needs: 'La Content Posting API di TikTok, con una verifica dell’app (qualche settimana).' },
  { channel: 'google', needs: 'L’accesso alla Business Profile API di Google per la scheda dell’attività, su richiesta.' },
]

/** The publisher of a channel: by hand until step 2. */
export function publisherFor(channel: SocialChannel): SocialPublisher {
  void channel
  return byHandPublisher
}
