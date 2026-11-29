import { withSite } from '@/features/site-api/http'
import { siteSetBirthday } from '@/features/site-api/loyalty'

/** Sets the birthday of an enrolled person, once (409 when it is already there). */
export function POST(request: Request) {
  return withSite(request, (site, body) => siteSetBirthday(site, body), 200, { kind: 'birthday' })
}
