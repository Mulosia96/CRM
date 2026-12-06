import 'server-only'
import { and, asc, desc, eq, gte, isNull } from 'drizzle-orm'
import { withUserDb } from '@/db/client'
import { catalogItems, events } from '@/db/schema'
import { aiEnabledFor } from '@/features/ai/run'
import { aiAvailable } from '@/features/ai/provider'
import { publicBase, publishedPages } from '@/features/landing/service'
import { can } from '@/features/members/permissions'
import { listMembers } from '@/features/members/service'
import { addDays, romeDay } from '@/lib/rome-time'
import type { ServiceCtx } from '@/lib/service-ctx'
import { businessContacts } from './service'

/** What the editor of a post offers: team, events, products, published landing pages and the business. */
export async function editorData(ctx: ServiceCtx) {
  const today = romeDay(new Date())
  const data = await withUserDb(ctx.userId, async tx => ({
    // Only what the role can see: RLS leaves out events (campaigns.view) and products (products.view) otherwise.
    events: can(ctx.role, 'campaigns', 'view')
      ? await tx
          .select({ id: events.id, name: events.name, startsOn: events.startsOn })
          .from(events)
          .where(and(eq(events.accountId, ctx.accountId), gte(events.endsOn, addDays(today, -30))))
          .orderBy(asc(events.startsOn))
          .limit(100)
      : [],
    products: can(ctx.role, 'products', 'view')
      ? (
          await tx
            .select({ id: catalogItems.id, name: catalogItems.name, imagePath: catalogItems.imagePath })
            .from(catalogItems)
            .where(and(eq(catalogItems.accountId, ctx.accountId), isNull(catalogItems.archivedAt)))
            .orderBy(desc(catalogItems.updatedAt))
            .limit(300)
        ).map(p => ({ id: p.id, name: p.name, hasPhoto: !!p.imagePath }))
      : [],
    pages: can(ctx.role, 'sites', 'view') ? await publishedPages(tx, ctx.accountId) : [],
    business: await businessContacts(tx, ctx.accountId),
  }))
  const members = (await listMembers(ctx)).map(m => ({ userId: m.userId, email: m.email }))
  return { ...data, members, aiEnabled: aiAvailable() && (await aiEnabledFor(ctx.accountId)), siteBase: publicBase() }
}
