import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/layout/page-header'
import { PostEditor } from '@/components/social/post-editor'
import { withUserDb } from '@/db/client'
import { can } from '@/features/members/permissions'
import { editorData } from '@/features/social/editor-data'
import { getPost } from '@/features/social/service'
import { getAppContext } from '@/lib/context'
import { guard } from '@/lib/guard'
import { utcToRomeLocal } from '@/lib/rome-time'

export const metadata = { title: 'Modifica il post' }

export default async function EditPostPage({ params }: PageProps<'/social/[id]/modifica'>) {
  const ctx = await getAppContext()
  guard(ctx, 'social', 'edit')
  const { id } = await params
  const post = await withUserDb(ctx.userId, tx => getPost(tx, ctx.account.id, id))
  if (!post) notFound()
  const data = await editorData({ userId: ctx.userId, accountId: ctx.account.id, role: ctx.role })
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <PageHeader back={{ href: `/social/${post.id}`, label: post.title }} title="Modifica il post" help="/guida/social" />
      <PostEditor
        {...data}
        postId={post.id}
        media={post.media}
        canSend={can(ctx.role, 'social', 'send')}
        initial={{
          title: post.title,
          channels: post.channels,
          body: post.body,
          channelTexts: post.channelTexts,
          link: post.link ?? '',
          landingPageId: post.landingPageId,
          scheduledAt: post.scheduledAt ? utcToRomeLocal(post.scheduledAt) : '',
          ownerUserId: post.ownerUserId,
          eventId: post.eventId,
          occasion: post.occasionName && post.occasionDate ? { key: post.occasionKey ?? '', name: post.occasionName, date: post.occasionDate } : null,
          productId: post.productId,
          status: post.status,
        }}
      />
    </div>
  )
}
