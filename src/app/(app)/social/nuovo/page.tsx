import { PageHeader } from '@/components/layout/page-header'
import { PostEditor } from '@/components/social/post-editor'
import { can } from '@/features/members/permissions'
import { SOCIAL_CHANNELS, type SocialChannel } from '@/features/social/channels'
import { editorData } from '@/features/social/editor-data'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { addDays, romeDay } from '@/lib/rome-time'

export const metadata = { title: 'Nuovo post' }

const UUID = /^[0-9a-f-]{36}$/i
const DAY = /^\d{4}-\d{2}-\d{2}$/
const str = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')

/**
 * /social/nuovo, also from an occasion (?occasione=&data=&chiave=: the post a few days before), an event (?evento=),
 * a product (?prodotto=), a day of the calendar (?giorno=) or an idea of the assistant (?titolo=&testo=).
 */
export default async function NewPostPage({ searchParams }: PageProps<'/social/nuovo'>) {
  const ctx = await getAppContext()
  guard(ctx, 'social', 'edit')
  const sp = await searchParams
  const svc = { userId: ctx.userId, accountId: ctx.account.id, role: ctx.role }
  const data = await editorData(svc)
  const today = romeDay(new Date())
  const occasionDate = DAY.test(str(sp.data)) ? str(sp.data) : null
  const occasion = str(sp.occasione) && occasionDate ? { key: str(sp.chiave).slice(0, 80), name: str(sp.occasione).slice(0, 120), date: occasionDate } : null
  const eventId = UUID.test(str(sp.evento)) && data.events.some(e => e.id === str(sp.evento)) ? str(sp.evento) : null
  const productId = UUID.test(str(sp.prodotto)) && data.products.some(p => p.id === str(sp.prodotto)) ? str(sp.prodotto) : null
  const event = data.events.find(e => e.id === eventId)
  // A few days before the occasion or the event (never in the past), at 10.
  const before = (d: string) => (addDays(d, -3) > today ? addDays(d, -3) : d >= today ? d : today)
  const day = DAY.test(str(sp.giorno)) ? str(sp.giorno) : occasion ? before(occasion.date) : event ? before(event.startsOn) : ''
  const channels = str(sp.canali)
    .split(',')
    .filter((c): c is SocialChannel => (SOCIAL_CHANNELS as readonly string[]).includes(c))
  const title = str(sp.titolo).slice(0, 160) || occasion?.name || event?.name || data.products.find(p => p.id === productId)?.name || ''
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: '/social', label: 'Social' }} title="Nuovo post" help="/guida/social" />
      <PostEditor
        {...data}
        canSend={can(ctx.role, 'social', 'send')}
        initial={{
          title,
          channels: channels.length ? channels : ['facebook', 'instagram'],
          body: str(sp.testo).slice(0, 5000),
          channelTexts: {},
          link: '',
          landingPageId: null,
          scheduledAt: day ? `${day}T10:00` : '',
          ownerUserId: ctx.userId,
          eventId,
          occasion,
          productId,
          status: 'draft',
        }}
      />
    </div>
  )
}
