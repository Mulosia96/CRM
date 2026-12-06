import type { SocialChannel, SocialPostStatus } from '@/db/schema/social'

// The rules of each channel (tappa 16, Task 1), pure and tested: how long a text may be, how many photos, which
// formats, which shape of photo. Checked while writing; nothing here stops a post from being saved, it only warns.

export const SOCIAL_CHANNELS = ['facebook', 'instagram', 'linkedin', 'tiktok', 'google', 'altro'] as const satisfies readonly SocialChannel[]
export type { SocialChannel }

export type ChannelRules = {
  label: string
  /** Characters of the text. */
  maxText: number
  /** Hashtags beyond which the post looks like spam (or the channel cuts them). */
  maxHashtags: number
  maxPhotos: number
  video: boolean
  /** Without a photo or a video the channel does not publish. */
  needsMedia: boolean
  /** Links in the text can be clicked. */
  clickableLinks: boolean
  /** Shapes of photo accepted (width / height), null = any. */
  ratio: { min: number; max: number } | null
  /** Where the post is published by hand. */
  openUrl: string | null
}

export const CHANNELS: Record<SocialChannel, ChannelRules> = {
  facebook: {
    label: 'Facebook',
    maxText: 63206,
    maxHashtags: 5,
    maxPhotos: 10,
    video: true,
    needsMedia: false,
    clickableLinks: true,
    ratio: null,
    openUrl: 'https://www.facebook.com/',
  },
  instagram: {
    label: 'Instagram',
    maxText: 2200,
    maxHashtags: 30,
    maxPhotos: 10,
    video: true,
    needsMedia: true,
    clickableLinks: false,
    ratio: { min: 0.8, max: 1.91 },
    openUrl: 'https://www.instagram.com/',
  },
  linkedin: {
    label: 'LinkedIn',
    maxText: 3000,
    maxHashtags: 5,
    maxPhotos: 9,
    video: true,
    needsMedia: false,
    clickableLinks: true,
    ratio: null,
    openUrl: 'https://www.linkedin.com/feed/',
  },
  tiktok: {
    label: 'TikTok',
    maxText: 2200,
    maxHashtags: 10,
    maxPhotos: 10,
    video: true,
    needsMedia: true,
    clickableLinks: false,
    ratio: { min: 0.5, max: 0.8 },
    openUrl: 'https://www.tiktok.com/upload',
  },
  google: {
    label: 'Google (scheda dell’attività)',
    maxText: 1500,
    maxHashtags: 0,
    maxPhotos: 1,
    video: false,
    needsMedia: false,
    clickableLinks: true,
    ratio: null,
    openUrl: 'https://business.google.com/',
  },
  altro: { label: 'Altro', maxText: 10000, maxHashtags: 30, maxPhotos: 10, video: true, needsMedia: false, clickableLinks: true, ratio: null, openUrl: null },
}

export const channelLabel = (c: SocialChannel) => CHANNELS[c]?.label ?? c

/** Files accepted (choice 3A): up to 10 photos of 10 MB or one video of 100 MB. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const VIDEO_TYPES = ['video/mp4'] as const
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024
export const MAX_PHOTOS = 10

export const isVideo = (type: string) => (VIDEO_TYPES as readonly string[]).includes(type)
export const isPhoto = (type: string) => (PHOTO_TYPES as readonly string[]).includes(type)

/** Why a new file cannot be added to the ones already there, or null. */
export function mediaProblem(file: { type: string; size: number }, existing: { contentType: string }[]): string | null {
  if (!isPhoto(file.type) && !isVideo(file.type)) return 'Si possono aggiungere foto JPEG, PNG o WebP e video MP4.'
  if (isPhoto(file.type) && file.size > MAX_PHOTO_BYTES) return 'Una foto può pesare al massimo 10 MB.'
  if (isVideo(file.type) && file.size > MAX_VIDEO_BYTES) return 'Il video può pesare al massimo 100 MB.'
  const hasVideo = existing.some(m => isVideo(m.contentType))
  if (isVideo(file.type) && existing.length > 0) return 'Un post ha o un video o delle foto: togli prima quello che c’è.'
  if (hasVideo) return 'Un post ha o un video o delle foto: togli prima il video.'
  if (existing.length >= MAX_PHOTOS) return `Al massimo ${MAX_PHOTOS} foto per post.`
  return null
}

// --- Checks while writing -----------------------------------------------------------------------------------------

export type ChannelIssue = { channel: SocialChannel; level: 'error' | 'warn'; code: string; text: string }
export type MediaInfo = { contentType: string; width?: number | null; height?: number | null }

const HASHTAG = /(^|\s)#[\p{L}\p{N}_]+/gu
const URL_IN_TEXT = /\bhttps?:\/\/\S+|\bwww\.\S+/i

export const countHashtags = (text: string) => (text.match(HASHTAG) ?? []).length
/** Characters as the channels count them (an emoji is one). */
export const textLength = (text: string) => [...text].length

/** The text that goes on a channel: its own if changed, otherwise the common one. */
export const textFor = (channel: SocialChannel, body: string, channelTexts: Partial<Record<SocialChannel, string>>) => channelTexts[channel] ?? body

export function channelIssues(input: {
  channels: SocialChannel[]
  body: string
  channelTexts: Partial<Record<SocialChannel, string>>
  media: MediaInfo[]
  link?: string | null
}): ChannelIssue[] {
  const out: ChannelIssue[] = []
  const photos = input.media.filter(m => isPhoto(m.contentType))
  const videos = input.media.filter(m => isVideo(m.contentType))
  for (const channel of input.channels) {
    const r = CHANNELS[channel]
    if (!r) continue
    const text = textFor(channel, input.body, input.channelTexts)
    const len = textLength(text)
    const add = (level: ChannelIssue['level'], code: string, t: string) => out.push({ channel, level, code, text: t })
    if (len > r.maxText) add('error', 'too_long', `Il testo è troppo lungo di ${len - r.maxText} caratteri (massimo ${r.maxText}).`)
    if (!text.trim() && input.media.length === 0) add('error', 'empty', 'Manca il testo.')
    const tags = countHashtags(text)
    if (r.maxHashtags === 0 && tags > 0) add('warn', 'hashtags', 'Qui gli hashtag non servono: si possono togliere.')
    else if (tags > r.maxHashtags) add('warn', 'hashtags', `Troppi hashtag: ${tags}, meglio non più di ${r.maxHashtags}.`)
    if (r.needsMedia && input.media.length === 0)
      add('error', 'needs_media', channel === 'tiktok' ? 'Serve un video o almeno una foto.' : 'Serve almeno una foto o un video.')
    if (photos.length > r.maxPhotos) add('error', 'too_many_photos', `Troppe foto: al massimo ${r.maxPhotos}.`)
    if (videos.length > 0 && !r.video) add('error', 'no_video', 'Qui non si pubblicano video: usa una foto.')
    if (r.ratio) {
      const off = photos.filter(p => p.width && p.height && !ratioFits(p.width, p.height, r.ratio!))
      if (off.length > 0)
        add(
          'warn',
          'ratio',
          `${off.length === 1 ? 'Una foto ha' : `${off.length} foto hanno`} una forma che verrà tagliata: ritagliala in ${suggestedCrop(channel)}.`,
        )
    }
    if (!r.clickableLinks && (URL_IN_TEXT.test(text) || input.link))
      add('warn', 'link', 'Qui i link nel testo non si possono cliccare: scrivi “link in bio” e metti il link nel profilo.')
  }
  return out
}

export const ratioFits = (w: number, h: number, r: { min: number; max: number }) => {
  const x = w / h
  return x >= r.min - 0.01 && x <= r.max + 0.01
}

/** The shape to suggest for "ritaglia". */
export function suggestedCrop(channel: SocialChannel): CropRatio {
  return channel === 'tiktok' ? '9:16' : channel === 'instagram' ? '4:5' : '1:1'
}

export const CROP_RATIOS = { '1:1': 1, '4:5': 0.8, '16:9': 16 / 9, '9:16': 9 / 16 } as const
export type CropRatio = keyof typeof CROP_RATIOS

/** The biggest centred rectangle of the shape asked for, inside a photo of w × h. */
export function cropBox(w: number, h: number, ratio: CropRatio): { x: number; y: number; width: number; height: number } {
  const r = CROP_RATIOS[ratio]
  let width = w
  let height = Math.round(w / r)
  if (height > h) {
    height = h
    width = Math.round(h * r)
  }
  return { x: Math.floor((w - width) / 2), y: Math.floor((h - height) / 2), width, height }
}

// --- Links with utm -----------------------------------------------------------------------------------------------

/** utm_source per channel: what the landing pages and the reports read as "social". */
export const UTM_SOURCE: Record<SocialChannel, string> = {
  facebook: 'facebook',
  instagram: 'instagram',
  linkedin: 'linkedin',
  tiktok: 'tiktok',
  google: 'google_business',
  altro: 'social',
}

export function channelFromUtm(source: string | null | undefined): SocialChannel | null {
  const v = (source ?? '').toLowerCase().trim()
  const hit = (Object.entries(UTM_SOURCE) as [SocialChannel, string][]).find(([, s]) => s === v)
  if (hit) return hit[0]
  if (v === 'fb') return 'facebook'
  if (v === 'ig') return 'instagram'
  return null
}

/**
 * The link of a post for a channel: utm_source=<channel>, utm_medium=social and, for the pages of the CRM,
 * utm_content=<post> so that the visits arrive on the post. Utm already written by the person stay.
 */
export function linkWithUtm(link: string, channel: SocialChannel, postId?: string | null): string {
  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`)
  } catch {
    return link
  }
  if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', UTM_SOURCE[channel])
  if (!u.searchParams.has('utm_medium')) u.searchParams.set('utm_medium', 'social')
  if (postId && !u.searchParams.has('utm_content')) u.searchParams.set('utm_content', postId)
  return u.toString()
}

// --- Personal data in the text --------------------------------------------------------------------------------------

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu
const PHONE = /(?:\+|00)?\d[\d\s./-]{7,}\d/g
const digits = (s: string) => s.replace(/\D/g, '').replace(/^(00)?39(?=\d{8,})/, '')

/**
 * Emails and phone numbers in the text that are not those of the business: a post is public, a customer's number
 * there is an accident (plan, Global Constraints).
 */
export function personalDataIn(text: string, business: { emails: string[]; phones: string[] }): string[] {
  const own = new Set(business.emails.map(e => e.toLowerCase().trim()))
  const ownPhones = new Set(business.phones.map(digits).filter(Boolean))
  const found: string[] = []
  for (const m of text.match(EMAIL) ?? []) if (!own.has(m.toLowerCase())) found.push(m)
  for (const m of text.match(PHONE) ?? []) {
    const d = digits(m)
    if (d.length < 8 || d.length > 13) continue
    // Dates and prices are not phone numbers: at least 8 digits in a row once the spaces are gone, and not a year span.
    if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,4}$/.test(m.trim())) continue
    if (!ownPhones.has(d)) found.push(m.trim())
  }
  return [...new Set(found)]
}

// --- States ---------------------------------------------------------------------------------------------------------

export type SocialPostState = 'draft' | 'scheduled' | 'due' | 'published' | 'skipped'

export const STATE_LABEL: Record<SocialPostState, string> = {
  draft: 'Bozza',
  scheduled: 'Programmato',
  due: 'Da pubblicare',
  published: 'Pubblicato',
  skipped: 'Saltato',
}

/** "Da pubblicare": scheduled and its time has come. */
export function postState(p: { status: SocialPostStatus; scheduledAt: Date | string | null }, now = new Date()): SocialPostState {
  if (p.status === 'scheduled' && p.scheduledAt && new Date(p.scheduledAt).getTime() <= now.getTime()) return 'due'
  return p.status
}

/** Due for more than 2 days and still not marked: "rimasti indietro" on the home page. */
export const LATE_MS = 2 * 24 * 60 * 60 * 1000
export const isLate = (p: { status: SocialPostStatus; scheduledAt: Date | string | null }, now = new Date()) =>
  postState(p, now) === 'due' && now.getTime() - new Date(p.scheduledAt!).getTime() > LATE_MS
