import { withSite } from '@/features/site-api/http'
import { siteEnroll } from '@/features/site-api/loyalty'

/** Enrols a person in the points programme, with the consent text they accepted. */
export function POST(request: Request) {
  return withSite(request, (site, body) => siteEnroll(site, body), 200, { kind: 'enroll' })
}
