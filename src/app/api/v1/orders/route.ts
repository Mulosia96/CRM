import { withSite } from '@/features/site-api/http'
import { siteCreateOrder } from '@/features/site-api/orders'

/** New order from the site: 201 when created, 200 when the same externalId already existed. */
export function POST(request: Request) {
  return withSite(
    request,
    (site, body) => siteCreateOrder(site, body),
    data => (data.created ? 201 : 200),
    { kind: 'order' },
  )
}
