// Checks the Stripe setup and says what is missing (plan tappa 8, Task 13). Guide: docs/stripe.md.
// Usage:  npm run stripe:check   (reads .env.local; online, the variables of the server)
// It reads only settings (prices, webhook, portal, payment methods): never customers or payments.
import { config as loadEnv } from 'dotenv'
import postgres from 'postgres'
import Stripe from 'stripe'
import { checkEnv, checkStripe, type CheckLine, type PlanPrice } from '../src/features/billing/stripe-check'

loadEnv({ path: '.env.local', quiet: true })

const DEFAULT_PLANS: PlanPrice[] = [
  { key: 'base', name: 'Base', monthlyCents: 1900, yearlyCents: 19000 },
  { key: 'pro', name: 'Pro', monthlyCents: 3900, yearlyCents: 39000 },
]

/** The prices are those of Simone's panel (table plans); without a database, the starting ones. */
async function plans(): Promise<PlanPrice[]> {
  if (!process.env.DATABASE_URL) return DEFAULT_PLANS
  const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} })
  try {
    const rows = await sql<{ key: 'base' | 'pro'; name: string; monthly_cents: number; yearly_cents: number }[]>`
      select key, name, monthly_cents, yearly_cents from public.plans order by monthly_cents`
    return rows.map(r => ({ key: r.key, name: r.name, monthlyCents: r.monthly_cents, yearlyCents: r.yearly_cents }))
  } catch {
    console.log('(Database non raggiungibile: controllo i prezzi di partenza)')
    return DEFAULT_PLANS
  } finally {
    await sql.end()
  }
}

function print(title: string, lines: CheckLine[]) {
  console.log(`\n${title}`)
  for (const l of lines) {
    console.log(`  ${l.ok ? (l.warn ? '!' : '✓') : l.warn ? '!' : '✗'} ${l.text}`)
    if (l.fix) console.log(`      → ${l.fix}`)
  }
}

async function main() {
  const env = checkEnv(process.env)
  print('Variabili', env)
  if (!env[0].ok) {
    console.log('\nSenza la chiave segreta non posso controllare Stripe. Guida: docs/stripe.md')
    process.exit(1)
  }
  const s = new Stripe(process.env.STRIPE_SECRET_KEY!)
  const lines = await checkStripe(
    {
      prices: async keys => (await s.prices.list({ lookup_keys: keys, limit: 100 })).data,
      webhookEndpoints: async () => (await s.webhookEndpoints.list({ limit: 100 })).data,
      portalConfigured: async () => (await s.billingPortal.configurations.list({ active: true, limit: 1 })).data.length > 0,
      paymentMethods: async () => (await s.paymentMethodConfigurations.list({ limit: 20 })).data,
    },
    await plans(),
    process.env.NEXT_PUBLIC_SITE_URL ?? '',
  )
  print('Stripe', lines)
  const missing = [...env, ...lines].filter(l => !l.ok && !l.warn).length
  console.log(missing ? `\n${missing} cose da sistemare. Guida: docs/stripe.md` : '\nTutto pronto per i pagamenti.')
  process.exit(missing ? 1 : 0)
}

main().catch(e => {
  // Stripe's message only (wrong key, no network): never the key itself.
  console.error(`\nStripe non risponde: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
})
