import { siteUpsertContact } from '@/features/site-api/contacts'
import { withSite } from '@/features/site-api/http'

/** Creates or completes a person (found by email or phone) and records the consents given on the site. */
export function POST(request: Request) {
  return withSite(request, (site, body) => siteUpsertContact(site, body), 200, { kind: 'contact' })
}
