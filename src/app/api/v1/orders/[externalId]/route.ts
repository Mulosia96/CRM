import { withSite } from '@/features/site-api/http'
import { siteUpdateOrder } from '@/features/site-api/orders'

/** { "status": "completed" } credits the points; { "status": "cancelled" } returns the points spent. */
export async function PATCH(request: Request, ctx: RouteContext<'/api/v1/orders/[externalId]'>) {
  const { externalId } = await ctx.params
  return withSite(request, (site, body) => siteUpdateOrder(site, externalId, body), 200, { kind: 'order_update', target: externalId })
}
