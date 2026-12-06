import { Heart, MessageCircle, Play, Send, Share2, ThumbsUp } from 'lucide-react'
import type { SocialChannel } from '@/db/schema/social'
import { channelLabel, linkWithUtm } from '@/features/social/channels'
import { cn } from '@/lib/utils'

// How a post looks on each channel (tappa 16, Task 1): a card drawn by us, close to the real one but without the
// official logos and colours, so that the person sees where the text is cut and how the photos are shown.

export type PreviewMedia = { key: string; url: string | null; video: boolean; name: string }

const CUT: Partial<Record<SocialChannel, number>> = { instagram: 125, linkedin: 210, facebook: 480, tiktok: 100 }

function Text({ text, channel }: { text: string; channel: SocialChannel }) {
  const cut = CUT[channel]
  const chars = [...text]
  const short = cut && chars.length > cut ? chars.slice(0, cut).join('') : null
  return (
    <p className="text-sm break-words whitespace-pre-wrap">
      {short ?? text}
      {short && <span className="text-muted-foreground">… altro</span>}
      {!text.trim() && <span className="text-muted-foreground italic">Ancora senza testo</span>}
    </p>
  )
}

function Media({ media, square }: { media: PreviewMedia[]; square?: boolean }) {
  if (media.length === 0) return null
  const first = media[0]
  return (
    <div className={cn('relative overflow-hidden bg-muted', square ? 'aspect-[4/5]' : 'aspect-video')}>
      {first.url && !first.video ? (
        // eslint-disable-next-line @next/next/no-img-element -- short signed links or local previews, not optimisable
        <img src={first.url} alt="" className="size-full object-cover" />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <Play className="size-10" aria-hidden />
          <span className="sr-only">Video</span>
        </div>
      )}
      {media.length > 1 && <span className="absolute top-2 right-2 rounded-full bg-card px-2 py-0.5 text-xs font-medium">1/{media.length}</span>}
    </div>
  )
}

export function PostPreview({
  channel,
  text,
  media,
  link,
  business,
  postId,
}: {
  channel: SocialChannel
  text: string
  media: PreviewMedia[]
  link: string | null
  business: string
  postId?: string
}) {
  const initial = business.trim().charAt(0).toUpperCase() || 'A'
  const head = (
    <div className="flex items-center gap-2 p-3">
      <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground" aria-hidden>
        {initial}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{business || 'La tua attività'}</span>
        <span className="block text-xs text-muted-foreground">
          {channel === 'linkedin' ? 'Pagina aziendale' : channel === 'google' ? 'Aggiornamento' : 'Adesso'}
        </span>
      </span>
    </div>
  )
  const url = link ? linkWithUtm(link, channel, postId) : null
  const linkCard = url && channel !== 'instagram' && channel !== 'tiktok' && media.length === 0 && (
    <div className="mx-3 mb-3 rounded-lg border bg-muted p-2 text-xs break-all text-muted-foreground">{new URL(url).host}</div>
  )
  const actions = (icons: (typeof Heart)[]) => (
    <div className="flex gap-4 border-t px-3 py-2 text-muted-foreground" aria-hidden>
      {icons.map((I, i) => (
        <I key={i} className="size-4" />
      ))}
    </div>
  )
  return (
    <figure className="w-full max-w-sm overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm">
      <figcaption className="sr-only">Anteprima su {channelLabel(channel)}</figcaption>
      {channel === 'instagram' || channel === 'tiktok' ? (
        <>
          {head}
          <Media media={media} square />
          {actions([Heart, MessageCircle, Send])}
          <div className="px-3 pb-3">
            <Text text={text} channel={channel} />
          </div>
        </>
      ) : (
        <>
          {head}
          <div className="px-3 pb-3">
            <Text text={text} channel={channel} />
          </div>
          <Media media={media} />
          {linkCard}
          {channel === 'google' && url && <p className="mx-3 mb-3 text-sm font-semibold text-primary">Scopri di più</p>}
          {actions([ThumbsUp, MessageCircle, Share2])}
        </>
      )}
    </figure>
  )
}
