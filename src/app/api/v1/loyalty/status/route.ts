import { withSite } from '@/features/site-api/http'
import { siteLoyaltyStatus } from '@/features/site-api/loyalty'

/** Points of the person with ?phone= or ?email= ({ enrolled: false } when unknown). */
export function GET(request: Request) {
  const params = new URL(request.url).searchParams
  return withSite(request, site => siteLoyaltyStatus(site, { phone: params.get('phone') ?? undefined, email: params.get('email') ?? undefined }))
}
