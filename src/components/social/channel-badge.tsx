import type { SocialChannel } from '@/db/schema/social'
import { channelLabel, STATE_LABEL, type SocialPostState } from '@/features/social/channels'
import { cn } from '@/lib/utils'

// Channels are shown with a short sign of our own, never the official logos (plan, Task 1); the name is always
// there for screen readers. States are written next to their colour.

export const CHANNEL_SHORT: Record<SocialChannel, string> = { facebook: 'Fb', instagram: 'Ig', linkedin: 'In', tiktok: 'Tt', google: 'G', altro: '…' }

export function ChannelBadge({ channel, className }: { channel: SocialChannel; className?: string }) {
  return (
    <span
      className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted px-1 text-[10px] leading-none font-semibold', className)}
      title={channelLabel(channel)}
    >
      <span aria-hidden>{CHANNEL_SHORT[channel]}</span>
      <span className="sr-only">{channelLabel(channel)}</span>
    </span>
  )
}

export function ChannelBadges({ channels }: { channels: SocialChannel[] }) {
  return (
    <span className="inline-flex flex-wrap gap-0.5">
      {channels.map(c => (
        <ChannelBadge key={c} channel={c} />
      ))}
    </span>
  )
}

export const STATE_TONE: Record<SocialPostState, string> = {
  draft: 'border-dashed bg-card text-muted-foreground',
  scheduled: 'border-primary/50 bg-primary/10',
  due: 'border-warning bg-warning/15',
  published: 'border-success/60 bg-success/10',
  skipped: 'bg-muted text-muted-foreground line-through',
}

export function PostStateBadge({ state, late }: { state: SocialPostState; late?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium no-underline',
        STATE_TONE[state],
        state === 'skipped' && 'no-underline',
      )}
    >
      {late ? 'In ritardo' : STATE_LABEL[state]}
    </span>
  )
}
