import { withSite } from '@/features/site-api/http'
import { siteProgram } from '@/features/site-api/loyalty'

/** The loyalty rules the site shows: points per euro, rewards, birthday gift. */
export function GET(request: Request) {
  return withSite(request, site => siteProgram(site))
}
